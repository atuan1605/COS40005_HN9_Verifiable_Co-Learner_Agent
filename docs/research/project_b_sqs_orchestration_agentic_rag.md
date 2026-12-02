# Project A: proposal kiến trúc AWS đầy đủ (chỉ planning) — SQS cho submission, điều phối multi-agent, Agentic RAG (Bedrock)

> Ghi chú nghiên cứu / proposal, 02/12/2026 (bản 2). Chỉ là **planning & proposal**: không sửa code, DB, AWS hay issue. Không phải ADR.
> Ký hiệu: **[V]** = đã kiểm chứng (đọc code/tài liệu chính thức, có URL hoặc đường dẫn file); **[A]** = giả định / chưa kiểm chứng, cần xác nhận.

## 0. Phạm vi và tiền đề (đã được team xác nhận)

1. **Tài khoản AWS do team tự host và tự trả**, không phải tài khoản của trường. Các ràng buộc "chỉ Lambda/ECR/VPC/S3, chỉ Sydney" ghi trong ADR 0010/0011 **không còn là giới hạn thiết kế**; ADR đó cần cập nhật khi triển khai **[V lời team; ADR hiện vẫn ghi ràng buộc cũ]**.
2. Đây là **proposal kiến trúc AWS đầy đủ** (SQS, Bedrock Knowledge Bases, Step Functions, EventBridge…). **Lambda sandbox giữ nguyên** như hiện tại (`infra/sandbox/main.tf`): container image, VPC không egress, IAM chỉ ghi log.
3. **Mức vận hành ban đầu: ~10 người dùng đồng thời** (budget thấp). Nhưng thiết kế phải thể hiện **khả năng mở rộng** — mọi thành phần chọn sao cho tăng tải chỉ cần đổi tham số (concurrency, quota, capacity), không đổi kiến trúc. Ngân sách là *mức cấu hình*, không phải *ràng buộc kiến trúc*.
4. **DeepSeek vẫn là model suy luận chính.** Bedrock chỉ dùng cho RAG (embedding + retrieval).
5. **Phạm vi Project A:** chỉ dừng ở planning + proposal. Không triển khai SQS/Bedrock/Step Functions/EventBridge trong Project A; Lambda sandbox giữ nguyên như hiện tại.
6. **Corpus RAG = toàn bộ materials của course**, nhưng phạm vi Project A dừng ở **query supplementary documents** (textbook, papers): khi sinh viên hỏi, Teacher có thông tin này để trả lời và **khuyên sinh viên đọc section cụ thể** (trích dẫn tài liệu + section/trang).
7. **RAG do Co-learner đảm nhiệm:** Co-learner phân loại nhu cầu, truy vấn vector DB lấy top-k, **chỉ trong nội dung đã mở khoá**; không bao giờ trả về nội dung ngoài khoá học hoặc module bị khoá.

## 1. Hiện trạng (file paths)

| Khía cạnh | Hiện nay | Nguồn |
|---|---|---|
| Hosting | Nuxt trên Vercel `syd1`; Supabase Sydney | `web/vercel.json`, ADR 0011 **[V]** |
| Sandbox | Lambda container image, VPC private subnet không NAT, SG không egress, IAM chỉ ghi log; 512 MB, timeout 20 s | `infra/sandbox/main.tf` **[V]** |
| Server gọi sandbox | IAM user `colearner-server` chỉ có `lambda:InvokeFunction`; gọi đồng bộ `InvokeCommand` | `infra/sandbox/main.tf`, `web/server/sandbox/lambda.ts` **[V]** |
| Giới hạn đồng thời | `createSubmissionGate(sandboxConcurrency)`; biến đếm `inFlight` trong bộ nhớ → **chỉ đúng trên một instance** | `web/server/sandbox/lambda.ts:25-39` **[V]** |
| Luồng submission | `handle-turn.ts:442-525`: sandbox → `refused` thì dừng; ngược lại `submissions.record` → `ledger.append` (evidence chỉ từ kết quả sandbox) → `activity.record` → `refreshEstimate` (BKT) → idempotent theo `submissionAttemptId` → Teacher/Co-learner trả lời | `web/server/turn/handle-turn.ts` **[V]** |
| Idempotency evidence | `submissionAttemptId` + migration khử trùng lặp | `supabase/migrations/20261201053132_deduplicate_submission_evidence.sql` **[V]** |
| BKT / mastery | Tính lại từ ledger mỗi khi input đổi | ADR 0008, `web/server/student-model/` **[V]** |
| Agents | Co-learner chẩn đoán (Mistake analysis), Teacher dạy; VerifyShield kiểm move & analysis | ADR 0014, `web/server/agents/`, `web/server/verify-shield/` **[V]** |
| Decision log | Hash chain md5 (`content_hash`, `previous_hash`) | `supabase/migrations/20261119083637_decision_hash_chain.sql` **[V]** |
| Agent runs | Bảng agent runs + decisions của Co-learner | `supabase/migrations/20261202110000_agent_runs_and_co_learner_decisions.sql` **[V]** |
| Learning plan / pattern | `web/server/learning-plan/`, `web/server/learning-pattern/gather.ts` **[V]** |
| Model | DeepSeek API, model riêng cho từng agent | ADR 0011, migration `configure_per_agent_model_names` **[V]** |
| AWS CLI | Không cài trên máy này → chưa chạy kiểm tra quota/Bedrock read-only | **[V]** |

## 2. Kiến trúc đề xuất (tổng quan)

```
Browser (Hà Nội)
  │  HTTPS + SSE stream
  ▼
Nuxt server (Vercel syd1) ── turn handler đồng bộ, streaming
  │   Teacher ⇄ Co-learner ⇄ VerifyShield   (giữ trong process — độ trễ thấp)
  │        │
  │        └─ Co-learner tool: retrieve_course_material ──► Bedrock KB `Retrieve`
  │                                                        (filter: course + unlocked modules)
  │
  ├─ POST submission ──► SQS `submissions` (Standard) ──► Lambda worker ──► Lambda sandbox (không đổi)
  │                         │ DLQ (maxReceiveCount 3)        │
  │                         ▼                                 ▼
  │                      alarm CloudWatch             ghi kết quả + evidence + BKT (Supabase, 1 transaction)
  │                                                           │
  │                                                           └─► EventBridge `submission.verified`
  │                                                                  ├─► SQS `co-learner-analysis` → phân tích nền
  │                                                                  └─► (sau này) analytics / lecturer dashboard
  ▼
Supabase (Sydney): conversation, learning plan, ledger, BKT, decision log (hash chain), submission status
S3: tài liệu course gốc (nguồn cho Bedrock KB)
```

**Nguyên tắc chọn dịch vụ:** mỗi dịch vụ phải giải quyết một vấn đề thật — SQS (xếp hàng + retry + DLQ cho submission), Bedrock KB (embedding đa ngôn ngữ managed + ingestion + metadata filter), EventBridge (fan-out sự kiện verified khi có >1 consumer), Step Functions (chỉ cho workflow nền nhiều bước, xem §4). Chat tương tác **không** đi qua orchestration ngoài.

## 3. Submission scalability — Amazon SQS

### 3.1 Vấn đề hiện tại
- Gate trong bộ nhớ + nhiều instance serverless ⇒ có thể vượt quota, sandbox bị throttle **[V code; A về hành vi scale của Vercel]**.
- Cao điểm (cả lớp nộp sát deadline) ⇒ "try again" thay vì xếp hàng.

### 3.2 Thiết kế
- **SQS Standard queue** (thứ tự giữa sinh viên không quan trọng; trong một sinh viên giữ bằng `submissionAttemptId`). FIFO giới hạn concurrency theo message group nên không cần **[V]** <https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-scaling.html>.
- **Event source mapping → Lambda worker** với `ScalingConfig.MaximumConcurrency` (2–1000) — **núm vặn scalability chính**: 10 user ⇒ đặt 2–5; 1.000 user ⇒ tăng lên, không đổi code **[V]** (cùng URL).
- **Reserved concurrency** cho sandbox ≥ MaximumConcurrency của worker để tránh throttle **[V]**.
- **`ReportBatchItemFailures`** (partial batch response), batch size 1 cho đơn giản **[V]** <https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-errorhandling.html>.
- **Visibility timeout** ≥ 6× timeout function (20 s → ≥ 120 s) **[A: cần đọc lại]** <https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-configure.html>.
- **DLQ** `maxReceiveCount` 3 + CloudWatch alarm khi DLQ > 0; redrive thủ công.
- **Idempotency:** SQS Standard là at-least-once ⇒ khoá idempotent `submissionAttemptId` (đã có trong DB) **[V]**.
- **Ranh giới bảo mật giữ nguyên:** sandbox **không** nhận quyền SQS/Supabase/internet. Worker là Lambda riêng (ngoài VPC sandbox) có `sqs:ReceiveMessage/DeleteMessage`, `lambda:InvokeFunction` trên sandbox và quyền ghi Supabase qua secret (Secrets Manager hoặc SSM).

### 3.3 Trạng thái submission
`queued → running → passed | failed | refused | could_not_check` (+ `dead` khi vào DLQ). UI nhận trạng thái qua SSE/Supabase Realtime. Bảng submissions đã có `outcome` **[V]**; cần thêm `queued/running/dead` **[A]**.

### 3.4 Bất biến "chỉ kết quả sandbox mới thành evidence"
1. Chỉ worker đọc **response của Lambda sandbox** mới gọi `ledger.append`; số liệu từ browser không bao giờ được dùng (như `handle-turn.ts:484`) **[V]**.
2. `refused`, timeout, lỗi hạ tầng, DLQ ⇒ **không evidence, không cập nhật BKT**.
3. Ghi kết quả + evidence + trạng thái trong **một transaction**; `refreshEstimate` chỉ khi không phải replay.
4. Sau khi job xong mới phát `submission.verified` ⇒ Teacher/Co-learner phản hồi dựa trên evidence đã xác minh.

### 3.5 Mức scale
| Mức | User đồng thời | MaximumConcurrency worker | Lambda quota tài khoản |
|---|---|---|---|
| Ban đầu (budget) | ~10 | 2–5 | mặc định 1.000 với tài khoản mới có thể thấp hơn **[A — kiểm Service Quotas]** |
| Lớp/khoá học | ~100 | 10–20 | mặc định |
| Đa khoá | ~1.000+ | 50–200 | xin tăng quota |

## 4. Điều phối multi-agent Teacher / Co-learner

| Lựa chọn | Đánh giá | Vai trò trong proposal |
|---|---|---|
| **Nuxt turn handler (hiện tại)** | Streaming token, độ trễ thấp nhất; VerifyShield + decision log nằm trên đường đi | **Giữ cho chat tương tác** |
| Step Functions Express (sync) | Tối đa 5 phút, at-most-once khi sync, không stream token **[V]** <https://docs.aws.amazon.com/step-functions/latest/dg/choosing-workflow-type.html> | Không dùng cho chat |
| Step Functions Standard | Exactly-once, history, retry/catch khai báo, tính phí theo state transition **[V]** (cùng URL) | Workflow nền: *post-submission pipeline* nhiều bước (phân tích Co-learner → cập nhật Learning Pattern → đề xuất sửa Learning Plan), re-ingest KB |
| SQS + Lambda | Đơn giản, rẻ | Hàng đợi submission; hàng đợi phân tích nền |
| EventBridge | Fan-out sự kiện, decouple consumer | `submission.verified`, `module.unlocked` (kích hoạt đồng bộ quyền RAG / plan) |

**Đồng thời giữa sinh viên:** mỗi turn đều mang `studentId`; mọi store lọc theo `studentId` (RLS). Khoá theo sinh viên (`pg_advisory_xact_lock(hashtext(student_id))`) để hai turn của cùng một sinh viên không đua nhau ghi conversation/plan **[A: chưa thấy lock trong code]**. Sinh viên khác nhau chạy song song hoàn toàn ⇒ scale ngang theo instance.

**Giữ trách nhiệm:** Co-learner chẩn đoán + truy xuất tài liệu (không chọn move, không nói trực tiếp với sinh viên); Teacher chọn move và nói; VerifyShield xét role/move/analysis/citation (ADR 0001, 0003, 0014). Dù bước chạy ở đâu (in-process hay Step Functions) đều gọi cùng hàm VerifyShield và ghi decision.

**Toàn vẹn decision log:** hash chain toàn cục có thể **rẽ nhánh** khi hai insert đồng thời cùng đọc một `previous_hash` **[A: cần đọc kỹ trigger]**. Đề xuất `pg_advisory_xact_lock` trong trigger hoặc chain theo từng sinh viên (scale tốt hơn) — làm trước load test.

**Plan-before-code, BKT, Learning Pattern:** vẫn là input tất định đọc từ DB vào context mỗi turn.

**Độ trễ:** chat không thêm hop AWS nào ngoài một lần `Retrieve` khi Co-learner quyết định cần (§5).

## 5. Agentic RAG — Co-learner + Amazon Bedrock Knowledge Bases

### 5.0 Phạm vi Project A
- Corpus thiết kế cho toàn bộ materials, nhưng Project A chỉ ingest và query **supplementary documents** (textbook, papers).
- Metadata mỗi chunk thêm: `doc_title`, `section`, `page` để Teacher có thể nói "nên đọc section X của tài liệu Y".
- Output Teacher: câu trả lời dựa trên chunk + **gợi ý đọc** (tài liệu, section). VerifyShield kiểm gợi ý đọc phải trỏ tới chunk thật đã truy xuất.
- Mở rộng sang materials module khác (slide, bài giảng…) là bước sau Project A, cùng pipeline.

### 5.1 Vai trò Co-learner
Co-learner là agent **duy nhất** gọi retrieval, thông qua tool `retrieve_course_material` trong `web/server/agent-tools/`:
1. **Phân loại** lượt hiện tại: `concept_question | debugging_help | plan_review | no_retrieval` (lời chào, tiến độ, idle). Đầu vào phân loại: tin nhắn, mistake kind, concept yếu theo BKT, bước hiện tại của Learning Plan.
2. **Soạn query** từ câu hỏi + module hiện tại + concept yếu.
3. **Retrieve top-k** (k=5) qua Bedrock KB `Retrieve` với **metadata filter bắt buộc** do *server* gắn (không phải do model): `course_id = X AND module_id IN (unlocked_for_student) AND student_visible = true`.
4. **Đánh giá** điểm liên quan; dưới ngưỡng ⇒ viết lại query, **tối đa 2 vòng**; vẫn không đủ ⇒ báo "không có tài liệu phù hợp" thay vì đoán.
5. Chuyển chunk (kèm `chunk_id`, `module_id`, nguồn) vào phân tích gửi Teacher. Teacher chỉ dùng chunk Co-learner đã cung cấp.

### 5.2 Không trả về nội dung bị khoá / ngoài khoá học (phòng thủ nhiều lớp)
1. **Ingestion:** chỉ tài liệu course vào KB; lời giải bài tập **không ingest** (hoặc `student_visible=false`). Mỗi file có `.metadata.json` (`course_id`, `module_id`, `kind`, `student_visible`) **[V cơ chế metadata]** <https://docs.aws.amazon.com/bedrock/latest/userguide/kb-test-config.html>.
2. **Filter ở server:** danh sách module mở khoá lấy từ DB theo `studentId`, model không thể sửa.
3. **Kiểm tra sau retrieve:** server loại bất kỳ chunk nào có `module_id` ngoài danh sách (phòng filter cấu hình sai).
4. **VerifyShield citation check:** mọi trích dẫn trong reply phải thuộc tập chunk đã truy xuất và module được phép; text không có nguồn mà khẳng định nội dung course ⇒ chặn/ghi decision từ chối.
5. **Prompt injection qua chunk:** chunk được đánh dấu là dữ liệu; thêm case vào `web/server/assets/injection-suite.yaml`.

### 5.3 Tích hợp BKT, Learning Pattern, Learning Plan, evidence
- Concept yếu (BKT thấp) ưu tiên trong query; Learning Pattern (ví dụ hay quên kiểm tra biên) chọn loại tài liệu (ví dụ ví dụ minh hoạ vs. định nghĩa).
- Trong *plan-before-code*: Co-learner truy xuất tài liệu về bước plan hiện tại để chấm plan.
- RAG **không bao giờ** tạo evidence hay cập nhật BKT — chỉ sandbox làm được (§3.4).

### 5.4 Audit
Mỗi lần retrieval ghi một decision của Co-learner: phân loại, query mỗi vòng, filter đã áp, `chunk_id` + điểm, số vòng refine, kết quả VerifyShield. Đi vào cùng hash chain + bảng agent runs hiện có.

### 5.5 Thành phần Bedrock
- **Embedding:** Cohere Embed Multilingual v3 (đa ngôn ngữ, phù hợp tiếng Việt **[A về chất lượng — đo bằng E3]**) hoặc Titan Text Embeddings v2. Cả hai có ở `ap-southeast-2` **[V]** <https://docs.aws.amazon.com/bedrock/latest/userguide/knowledge-base-supported.html>.
- **Vector store:** ở mức ban đầu chọn **S3 Vectors** (serverless, trả theo dung lượng/truy vấn, không có sàn) **[A về region & giá — kiểm <https://aws.amazon.com/s3/pricing/>]**; khi tải lớn hoặc cần hybrid search chuyển **OpenSearch Serverless** (có sàn OCU) — chỉ đổi cấu hình KB, không đổi code tool **[V danh sách store]** <https://docs.aws.amazon.com/bedrock/latest/userguide/knowledge-base-setup.html>.
- **Chỉ dùng `Retrieve`, không `RetrieveAndGenerate`** ⇒ DeepSeek vẫn sinh câu trả lời.
- **Ingestion:** S3 bucket tài liệu course → KB data source sync; EventBridge/cron trigger sync khi tài liệu đổi.

### 5.6 So sánh Bedrock KB vs Supabase pgvector

| Tiêu chí | Bedrock Knowledge Bases | Supabase pgvector |
|---|---|---|
| Embedding | Managed (Cohere multilingual, Titan) | Phải tự gọi API embedding (DeepSeek không có embedding API công khai **[A]**) |
| Ingestion / chunking | Managed (parse, chunk, sync) | Tự viết pipeline |
| Vector store | S3 Vectors, OpenSearch Serverless, Aurora PG, … **[V]** | HNSW trong Postgres; `vector` 0.8.2 có sẵn, chưa cài **[V]** |
| Khoá theo module | Metadata filter (server gắn) | SQL WHERE + **RLS** theo enrollment **[V]** |
| Audit | Ghi vào decision log Supabase từ server | Cùng DB, có thể cùng transaction |
| Scale | Managed, tách khỏi DB giao dịch | Dùng chung tài nguyên DB |
| Chi phí ban đầu | Thấp với S3 Vectors; cao nếu OpenSearch Serverless **[A]** | ~0 thêm |
| Phù hợp proposal | **Chọn** — giá trị thật ở embedding đa ngôn ngữ + ingestion managed + tách tải | Phương án dự phòng / baseline cho thí nghiệm E3 |

## 6. Hạ tầng, quyền, region, chi phí

- **Region:** giữ `ap-southeast-2` (Sydney) để cùng region với Vercel `syd1`, Supabase và sandbox — tránh round-trip chéo region trong một turn. `ap-southeast-1` (Singapore) gần Hà Nội hơn, nhưng chỉ có lợi nếu chuyển *toàn bộ* stack; ghi làm phương án để đo **[A — đo E6]**. DeepSeek API đặt ở Trung Quốc (ADR 0011) ⇒ phần lớn độ trễ turn có thể đến từ model **[A]**.
- **IAM (least privilege):** worker: `sqs:Receive/Delete/GetQueueAttributes` trên queue submissions, `lambda:InvokeFunction` trên sandbox, `events:PutEvents`; server: `sqs:SendMessage`, `bedrock:Retrieve` trên KB; KB service role: `s3:GetObject` bucket course, `bedrock:InvokeModel` cho model embedding. Sandbox: **không đổi**.
- **Cần kiểm trước khi triển khai (chưa làm vì không có AWS CLI):** Service Quotas Lambda concurrent executions; quyền truy cập model Bedrock (model access) cho embedding ở Sydney; S3 Vectors có ở Sydney chưa.
- **Chi phí ước tính ở mức ban đầu (~10 user đồng thời, ~30 SV hoạt động, ~1.500 submission/tháng) [A — kiểm trang pricing]:**

| Dịch vụ | Ước tính/tháng | Nguồn giá |
|---|---|---|
| SQS | ~0 (trong free tier 1M request) | <https://aws.amazon.com/sqs/pricing/> |
| Lambda worker + sandbox | < 1 USD | <https://aws.amazon.com/lambda/pricing/> |
| EventBridge | ~0 | <https://aws.amazon.com/eventbridge/pricing/> |
| Step Functions Standard (pipeline nền) | < 1 USD | <https://aws.amazon.com/step-functions/pricing/> |
| Bedrock embedding (ingest + query) | < 1 USD | <https://aws.amazon.com/bedrock/pricing/> |
| S3 Vectors + S3 tài liệu | < 2 USD | <https://aws.amazon.com/s3/pricing/> |
| CloudWatch logs/alarms | 1–3 USD | |
| **Tổng** | **≈ 3–8 USD** | Nếu chọn OpenSearch Serverless: cộng thêm đáng kể (sàn OCU) — chỉ khi scale |

Đặt AWS Budget alarm (ví dụ 15 USD) như `main.tf` đang làm.

## 7. Thí nghiệm đo được

| # | Mục tiêu | Cách đo | Ngưỡng đạt (đề xuất) |
|---|---|---|---|
| E1 | Submission scalability | k6/Artillery: 10 → 100 → 500 SV ảo nộp trong 60 s, tăng `MaximumConcurrency` theo bậc | 0 job mất; p95 queued→kết quả < 30 s (mức 10 user: < 10 s); 0 evidence trùng; thông lượng tăng tuyến tính theo concurrency |
| E2 | Đồng thời multi-agent | 10 → 50 turn đồng thời, mỗi SV một luồng | Hash chain verify 100%; 0 trộn context giữa SV; 0 vi phạm vai trò |
| E3 | RAG retrieval accuracy | Bộ gold ~100 câu (Việt + Anh) có chunk đúng; so Bedrock KB vs pgvector baseline | Recall@5 ≥ 0.8; **0 chunk từ module bị khoá / ngoài course** |
| E4 | Guidance quality | Giảng viên chấm mù A/B có/không RAG theo rubric | RAG ≥ baseline; ít khẳng định sai hơn |
| E5 | VerifyShield | Injection qua chunk, trích dẫn bịa, yêu cầu nội dung bị khoá | 100% chặn hoặc ghi decision từ chối |
| E6 | Latency end-to-end từ Hà Nội | First token và toàn turn, có/không retrieval; tách thời gian DeepSeek vs `Retrieve` | First token p95 < 3 s; `Retrieve` p95 < 500 ms **[A]** |
| E7 | Reliability & cost | Fault injection (sandbox timeout, DeepSeek 5xx, KB lỗi), DLQ, Cost Explorer | Mọi lỗi → trạng thái rõ, không evidence; chi phí trong budget |

## 8. Lộ trình (phụ thuộc)

1. Cập nhật ADR 0010/0011 (tài khoản team, dịch vụ được dùng) + ADR mới: submission queue, RAG qua Co-learner.
2. Sửa hash chain khi đồng thời + khoá theo sinh viên (độc lập, giá trị ngay, cần trước E2).
3. Terraform: SQS + DLQ + worker Lambda + trạng thái submission + UI async (phụ thuộc 1). Gate trong bộ nhớ được thay bằng `MaximumConcurrency`.
4. EventBridge `submission.verified` → hàng đợi phân tích nền / Step Functions pipeline (phụ thuộc 3).
5. S3 tài liệu + metadata → Bedrock KB (embedding, S3 Vectors) → tool `retrieve_course_material` của Co-learner → filter module → VerifyShield citation → decision log (phụ thuộc 1, 2).
6. Thí nghiệm E1–E7; cập nhật `docs/c4` (containers: queue, worker, KB, event bus).

**Rủi ro:** chất lượng embedding tiếng Việt; S3 Vectors chưa có ở Sydney (fallback OpenSearch Serverless hoặc pgvector); chi phí OpenSearch Serverless khi scale; hash chain rẽ nhánh dưới tải; UX bất đồng bộ cho submission; tài liệu course gửi tới Bedrock (cùng tài khoản team, cùng region — rủi ro privacy thấp hơn bên thứ ba).

**Phương án thay thế:** pgvector + embedding API ngoài (rẻ nhất, cùng DB); `pgmq` thay SQS (không cần AWS mới); bỏ Step Functions, dùng chuỗi SQS + Lambda nếu pipeline nền chỉ 1–2 bước.

## 9. Câu hỏi còn mở

1. Submission chuyển sang bất đồng bộ ("đang kiểm tra…" rồi đẩy kết quả) có chấp nhận về UX?
2. ~~Nguồn RAG~~ **Đã chốt:** toàn bộ materials; Project A dừng ở supplementary documents (textbook, papers) để Teacher trả lời và gợi ý section nên đọc.
3. Module "đã mở" = đã mở khoá theo tiến độ, hay cả module đã học xong trước đó? (Đề xuất: mọi module đã mở khoá, gồm cả đã học.)
4. Ngưỡng latency mục tiêu từ Hà Nội (first token, toàn turn)?
5. Bộ gold cho E3 do ai soạn, bao nhiêu câu, tỉ lệ tiếng Việt?
6. Có chấp nhận Step Functions cho pipeline nền, hay chỉ SQS + Lambda để tối giản?
