# Hạ tầng AWS cho PoC và MVP của agent workflow

> Ghi chú nghiên cứu, 30/11/2026. Phạm vi: chỉ PoC và MVP (pilot với sinh viên thật), **không** phải hạ tầng production. Không sửa code hay tài liệu khác. Mọi khẳng định về AWS/Nitro đều có URL; chỗ nào chưa đọc được nguồn thì ghi rõ.

## 0. Tóm tắt

- **Ràng buộc quyết định mọi thứ:** tài khoản AWS của trường chỉ cho phép **Lambda, ECR, VPC, S3** và chỉ ở **`ap-southeast-2` (Sydney)**; một organisation policy chặn mọi region khác (`docs/adr/0010-submissions-verified-in-a-lambda-sandbox.md:20`). Vì vậy App Runner, ECS Fargate, Lightsail, Amplify gần như chắc chắn bị chặn, dù có tốt đến đâu. Cần xác nhận lại với người quản lý tài khoản (xem Câu hỏi mở).
- **PoC:** Nuxt build với Nitro preset `aws_lambda` + `streaming: true`, chạy trên **một Lambda function + Function URL (`RESPONSE_STREAM`)** ở Sydney, gọi sandbox Lambda đã có. Secrets là biến môi trường của Lambda. Logs ở CloudWatch. Chi phí ≈ **0–5 USD/tháng**.
- **MVP:** như PoC, thêm: deploy bằng GitHub Actions + OIDC, xin tăng concurrency (5 là quá ít), Co-learner async chạy bằng **Lambda async invoke (`InvocationType: Event`)** thay vì SQS, CloudWatch alarm + budget đã có. Chi phí ≈ **3–10 USD/tháng** (chưa tính DeepSeek và Supabase).
- **Rủi ro lớn nhất không nằm ở AWS:** Supabase ở Ireland (`eu-west-1`), server chuyển về Sydney thì mỗi query trong một turn đi vòng Úc–Âu. Đây là lý do mạnh nhất để cân nhắc giữ server ở Vercel `fra1` (như hiện nay) hoặc chuyển Supabase sang Sydney/Singapore.

## 1. Hiện trạng trong repo (fact)

### 1.1 Build và hosting hiện tại

| Fact | Bằng chứng |
|---|---|
| App Nuxt 4 (`nuxt ^4.6.3`), build bằng `nuxt build`, có `@aws-sdk/client-lambda` | `web/package.json:6`, `web/package.json:23`, `:24` |
| Không có Nitro preset AWS; chỉ có cấu hình Vercel `maxDuration: 300` | `web/nuxt.config.ts:34-38` |
| Host hiện tại là Vercel, region `fra1` | `web/vercel.json:3`, `docs/c4/04-deployment.md:5-7`, `docs/adr/0011-where-student-data-is-stored-and-processed.md:7` |
| ADR 0008 nói Render (Singapore) qua `render.yaml`, nhưng repo không có `render.yaml` — ADR này đã lệch so với thực tế (Vercel) | `docs/adr/0008-deploy-nuxt-on-render-after-main.md:1-3`; `ls render.yaml` không tồn tại |
| ADR 0008 ghi "AWS stays undesigned" và `pnpm build` đã cho ra Node server `web/.output/server/index.mjs` | `docs/adr/0008-deploy-nuxt-on-render-after-main.md:3`, `:9` |
| Không có Dockerfile cho web; chỉ có `sandbox/Dockerfile` cho sandbox | `sandbox/` |
| CI: `check.yml` (typecheck, test, benchmark, ml-demo, terraform validate, dry-run migrations), `schema-push.yml`. Không có job deploy lên AWS | `.github/workflows/check.yml:18-129` |
| IaC: Terraform cho sandbox (`infra/sandbox`) và state (`infra/terraform-state`) | `infra/sandbox/main.tf` |

### 1.2 Sandbox

- Chọn implementation: `NUXT_SANDBOX_FUNCTION` rỗng → chạy image Docker local (`container.ts`); có giá trị → gọi Lambda. Region mặc định `ap-southeast-2` (`web/server/sandbox/lambda.ts:82-97`, `web/nuxt.config.ts:27-31`).
- Gọi đồng bộ `InvokeCommand` với `InvocationType: 'RequestResponse'`, payload `{ code, tests[] }` (`web/server/sandbox/lambda.ts:55-66`, `:114-121`).
- Gate trong process: tối đa 5 submission đồng thời (`sandboxConcurrency = 5`, `web/server/sandbox/messages.ts:26`; `lambda.ts:25-39`), vì tài khoản chỉ cho **5 concurrent Lambda executions tổng cộng** (`docs/adr/0010-...md:20`).
- Lỗi 429/TooManyRequests → "try again in a moment"; `Task timed out` → tookTooLong (`lambda.ts:67-73`, `:133-152`).
- Terraform: ECR immutable, VPC + 2 private subnet không NAT, IAM role chỉ ghi log + quản lý ENI, IAM user `server` chỉ được invoke, Lambda `memory_size = 512`, `timeout = 20`, budget 50 USD (`infra/sandbox/main.tf:1-167`).
- Server xác thực với AWS bằng `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` của IAM user chỉ được invoke (`web/.env.example`, đoạn cuối).

### 1.3 Streaming

- `/turn` trả **NDJSON** (`application/x-ndjson`), header `cache-control: no-cache, no-transform`, `x-accel-buffering: no`, dùng `ReadableStream` + `sendStream` (`web/server/routes/turn.post.ts:91-111`). Không phải SSE, nhưng cũng cần chunked/streaming end-to-end.
- `/api/admin/security-run` cũng stream, có thể chạy vài phút (`web/server/api/admin/security-run.post.ts:97-117`, `web/nuxt.config.ts:31-33`).

### 1.4 Agents

- Turn orchestration trong process Nuxt (`web/server/turn/handle-turn.ts`, gọi từ `web/server/routes/turn.post.ts:62-89`).
- Co-learner (planned): timeout 5 giây, đồng bộ cho submit/run/quiz, **bất đồng bộ sau turn** cho tin nhắn chat có code (`docs/research/agents_architecture_workflow.md:57`, `:60`, `:156`, `:167`).

### 1.5 Biến môi trường / secrets cần có

Từ `web/.env.example` và `web/nuxt.config.ts:5-33`:

| Biến | Loại |
|---|---|
| `NUXT_PUBLIC_SUPABASE_URL`, `NUXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | public |
| `NUXT_SUPABASE_SECRET_KEY` | **secret** |
| `NUXT_MODEL`, `NUXT_MODEL_BASE_URL`, `NUXT_MODEL_NAME` | config |
| `NUXT_MODEL_API_KEY` | **secret** |
| `NUXT_ADMIN_EMAILS`, `LECTURER_EMAILS` | config |
| `DEMO_OWNER_PASSWORD`, `DEMO_LECTURER_PASSWORD` | **secret** |
| `NUXT_VERIFYSHELD` (lưu ý: chính tả trong `.env.example` khác key `verifyShield`, nên kiểm tra) | config |
| `NUXT_SANDBOX_FUNCTION`, `NUXT_SANDBOX_REGION` | config |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | **secret** — trên Lambda **không cần**: dùng execution role |
| `CODE_VERSION` (fallback `VERCEL_GIT_COMMIT_SHA`) | config (`web/server/code-version.ts:8`) |

## 2. Các lựa chọn AWS

| Lựa chọn | Streaming | Cold start | Chi phí nhỏ | Dễ cho SV | Được phép trong tài khoản trường? |
|---|---|---|---|---|---|
| **Lambda + Function URL (`RESPONSE_STREAM`)** | Có, Node.js managed runtime, tới 200 MB [L1] | Có (vài trăm ms–vài giây, chưa đo) | Free tier 1M request + 400.000 GB-s/tháng [L3] | Trung bình (Nitro có preset) | **Có** (Lambda đã dùng cho sandbox) |
| App Runner | — | — | — | Dễ | **Không**: đóng với khách hàng mới [A1] |
| ECS Express Mode / Fargate | Có (ALB) | Không (task chạy liên tục) | Fargate + ALB chạy 24/7, chưa xác minh giá | Dễ hơn trước (một lệnh) [A1] | Gần như chắc chắn **không** (SCP chỉ cho Lambda/ECR/VPC/S3) |
| Lightsail containers | — | — | Giá cố định (chưa đọc trang giá) | Dễ | Gần như chắc chắn **không** |
| Amplify Hosting SSR | Chưa xác minh | — | — | Dễ | Gần như chắc chắn **không** |

Chi tiết Lambda:

- Nitro preset `aws_lambda`; bật streaming bằng `awsLambda: { streaming: true }`; entry `.output/server/index.mjs` theo format handler Lambda [N1].
- Function URL có invoke mode `BUFFERED` (mặc định, 6 MB) hoặc `RESPONSE_STREAM` (200 MB), auth `NONE` hoặc `AWS_IAM` [L2].
- **Function URL không hỗ trợ streaming khi function nằm trong VPC** [L1] → web Lambda phải ở ngoài VPC (đúng ý: nó cần Internet để gọi Supabase và DeepSeek; sandbox thì vẫn trong VPC không NAT).
- 6 MB đầu không giới hạn băng thông, sau đó 2 MBps [L1] — không ảnh hưởng chat.
- **Stream bị client ngắt vẫn chạy tiếp và vẫn bị tính tiền tới hết** [L1] → đặt timeout hợp lý.
- Timeout tối đa 1.800 s (30 phút); memory 128–10.240 MB; biến môi trường tổng 4 KB [L4]. Security run vài phút vẫn vừa.
- Đề cập: tài khoản mới có quota concurrency giảm [L4]; tài khoản trường hiện chỉ 5 [ADR 0010].
- Có "Lambda Web Functions" mới (request timeout mặc định 30 s, tối đa 900 s) [L4] — chưa nghiên cứu, không khuyến nghị cho PoC.

Async post-turn (Co-learner):

- Trên Lambda, **không** nên "fire-and-forget trong process" sau khi response kết thúc: môi trường thực thi có thể bị đóng băng giữa các lần gọi (hành vi chung của Lambda; chưa trích được trang riêng cho điểm này — cần kiểm chứng).
- Lựa chọn đơn giản: gọi chính function (hoặc một function `colearner-worker`) với `InvocationType: Event`; Lambda tự xếp hàng và chạy, trả `202` ngay; mỗi lần chạy tối đa bằng timeout function [L5]. SQS không cần cho MVP (và có thể bị SCP chặn).
- Kết quả ghi vào Supabase; Teacher đọc ở turn sau — khớp thiết kế (`agents_architecture_workflow.md:57`).

Secrets:

- SSM Parameter Store Standard: không tốn thêm phí, 4 KB/giá trị [S1]. Secrets Manager: 0,40 USD/secret/tháng + 0,05 USD/10.000 API call [S2].
- Nhưng SCP có thể chặn cả SSM và Secrets Manager. Cách đơn giản nhất, được phép chắc chắn: **biến môi trường Lambda** (đặt qua Terraform với biến `sensitive`, hoặc qua console). Đủ cho PoC/MVP.

Logs: CloudWatch Logs free 5 GB/tháng (ingestion + archive + Logs Insights scan), sau đó khoảng 0,50 USD/GB ingestion [C1]. Sandbox đã có log group riêng (`infra/sandbox/main.tf:66`).

## 3. Khuyến nghị PoC

Mục tiêu: chứng minh app chạy được trên AWS với streaming và sandbox, ít dịch vụ nhất.

```mermaid
flowchart LR
  student["Trình duyệt SV"] -->|"HTTPS, NDJSON stream"| furl["Lambda Function URL<br/>RESPONSE_STREAM, auth NONE"]
  subgraph aws["AWS ap-southeast-2"]
    furl --> web["Lambda colearner-web<br/>Nitro aws_lambda, Node.js<br/>ngoài VPC"]
    web -->|"Invoke RequestResponse"| sbx["Lambda sandbox (đã có)<br/>VPC private, không NAT"]
    web --> logs["CloudWatch Logs"]
    sbx --> logs
  end
  web -->|"HTTPS"| supa["Supabase (eu-west-1)"]
  web -->|"HTTPS"| ds["api.deepseek.com"]
  student -->|"Pyodide"| cdn["cdn.jsdelivr.net"]
```

Dịch vụ: Lambda (2 function), Function URL, IAM role, CloudWatch Logs. (ECR chỉ cho sandbox như hiện tại.)

Bước chính:

1. Build: `NITRO_PRESET=aws_lambda pnpm build` và thêm `nitro.awsLambda.streaming = true` (thay đổi code — làm ở PR riêng, không thuộc ghi chú này).
2. Zip `.output/` (giới hạn 50 MB zipped / 250 MB unzipped [L4]); nếu vượt, đóng image và đẩy ECR. Kiểm tra static assets (`public/`, `_nuxt/`) có được function phục vụ không — chưa xác minh trong tài liệu Nitro, cần thử.
3. Terraform thêm vào `infra/`: function `colearner-web` (Node.js, 1024 MB, timeout ~300 s), Function URL `RESPONSE_STREAM`, role có `lambda:InvokeFunction` lên sandbox + ghi log. Bỏ IAM user access key.
4. Đặt biến môi trường (mục 1.5). Thêm Function URL vào Supabase Auth Site URL/Redirect URLs (như ADR 0008 đã nhắc).
5. Thử: một turn chat stream từng dòng, một submission qua sandbox, một security run.

Không đưa vào (cố ý): custom domain/CloudFront, WAF, CI deploy, SQS, Secrets Manager, multi-env/staging, provisioned concurrency — không cần để chứng minh khả thi.

Chi phí PoC (giả định 5 người thử, ~2.000 turn/tháng, 10 s × 1 GB): ~20.000 GB-s + vài nghìn request → nằm trong free tier [L3]; ECR ~1 GB ảnh sandbox (giá ECR chưa đọc). **≈ 0–2 USD/tháng.** Nếu free tier không áp dụng cho tài khoản tổ chức: 20.000 × 0,0000166667 ≈ 0,33 USD.

## 4. Khuyến nghị MVP (pilot với SV thật)

Thêm đúng những gì pilot cần: deploy lặp lại được, đủ concurrency, Co-learner async, cảnh báo.

```mermaid
flowchart LR
  gh["GitHub Actions<br/>OIDC, sau Check xanh trên main"] -->|"deploy zip/image"| web
  student["Trình duyệt SV"] -->|"HTTPS, NDJSON stream"| furl["Function URL<br/>RESPONSE_STREAM"]
  subgraph aws["AWS ap-southeast-2"]
    furl --> web["Lambda colearner-web<br/>reserved concurrency"]
    web -->|"RequestResponse"| sbx["Lambda sandbox<br/>VPC, không NAT"]
    web -->|"Invoke Event (async)"| co["Lambda colearner-worker<br/>cùng code, handler riêng"]
    web --> logs["CloudWatch Logs + Alarms"]
    co --> logs
    budget["AWS Budgets 50 USD (đã có)"]
  end
  web --> supa["Supabase"]
  co --> supa
  web --> ds["DeepSeek"]
  co --> ds
```

Bổ sung so với PoC:

1. **Xin tăng quota concurrent executions** (5 → ≥ 50). Mỗi turn đang stream giữ 1 concurrency cho web Lambda suốt thời gian chờ DeepSeek; một submission giữ thêm 1 cho sandbox. Với 5, chỉ ~2–3 SV dùng cùng lúc. Đặt reserved concurrency cho sandbox (5) để web không lấn hết.
2. **Co-learner async** qua `InvocationType: Event` [L5], bật retry mặc định nhưng bỏ qua kết quả trễ; idempotent theo turn id. Đồng bộ (5 s timeout) vẫn chạy trong web Lambda.
3. **Deploy CI**: job sau `Check` + `Schema push` (giữ nguyên tinh thần ADR 0008), dùng GitHub OIDC role (không key dài hạn). Cần xác nhận IAM OIDC provider được phép.
4. **CloudWatch alarm**: Errors và Throttles của 2–3 function, gửi email; log retention 14–30 ngày.
5. **Secrets**: vẫn env var; nếu SSM được phép, chuyển 4 secret sang Parameter Store Standard (miễn phí [S1]) và đọc lúc cold start.

Chi phí MVP (giả định 50 SV, 20 turn/ngày, 20 ngày học = 20.000 turn/tháng; 12 s × 1 GB mỗi turn; 5.000 submission × 3 s × 0,5 GB; 5.000 lần Co-learner × 5 s × 0,5 GB):
- Compute ≈ 240.000 + 7.500 + 12.500 = 260.000 GB-s → trong free tier 400.000 [L3]; nếu không có free tier ≈ 4,3 USD.
- Request ≈ 30.000 → ~0,01 USD [L3].
- Logs < 5 GB → 0 [C1].
- **≈ 0–10 USD/tháng.** DeepSeek (trường cấp) và Supabase giữ nguyên, không tính.

Không đưa vào (cố ý): ECS/Fargate/ALB (bị chặn, tốn tiền 24/7), SQS/EventBridge (Event invoke đủ), CloudFront/custom domain (thêm phức tạp; có thể sau), WAF, X-Ray, multi-AZ DB, staging — vượt phạm vi pilot.

## 5. Rủi ro

1. **Độ trễ Sydney ↔ Ireland:** mỗi turn có nhiều query Supabase (`turn.post.ts:62-86` tạo hơn 10 store). ADR 0011 đặt server ở Frankfurt chính vì lý do này (`docs/adr/0011-...md:7`). Từ Sydney, mỗi round trip có thể ~250–300 ms (ước tính, chưa đo) → turn chậm đi vài giây. Phương án: (a) đo trước trong PoC; (b) giữ web trên Vercel `fra1`, chỉ sandbox ở AWS (hiện trạng); (c) chuyển Supabase sang `ap-southeast-2` (Supabase có region Sydney — chưa kiểm chứng trong ghi chú này) — cần ADR mới vì liên quan dữ liệu SV.
2. **Concurrency 5** (mục 4.1) — rủi ro chặn pilot nếu không được tăng.
3. **SCP**: CloudWatch alarms, SNS email, IAM OIDC, SSM có thể bị chặn. Chưa xác minh.
4. **Cold start** của bundle Nuxt lớn (Pyodide, CodeMirror là phía client nhưng vẫn nằm trong `.output/public`) — đo trong PoC.
5. **Function URL auth `NONE`** là endpoint công khai; app đã tự xác thực bằng Supabase session, nhưng không có rate limit ở biên (ngoài giới hạn 60 turn/ngày trong app, `turn.post.ts:68`). Chấp nhận được cho pilot.
6. **Stream bị ngắt vẫn bị tính tiền** [L1]; timeout cần thấp hơn 300 s trừ security run.
7. Ghi `Event` async có retry → Co-learner có thể chạy 2 lần; cần idempotent.

## 6. Ảnh hưởng tới `docs/c4` (không sửa ở đây)

- `docs/c4/04-deployment.md` cần thêm sơ đồ "AWS (PoC/MVP)": node Lambda `colearner-web` + Function URL ở Sydney thay cho Vercel `fra1`, giữ node sandbox; MVP thêm `colearner-worker`. Bảng "Evidence for each node" cần trỏ tới Terraform mới.
- `docs/c4/02-containers.md`: chỉ cần sửa nếu Co-learner worker được coi là container riêng (một deployable unit riêng) — có lẽ có.
- ADR mới: "Deploy Nuxt on AWS Lambda in Sydney", (ADR 0008 về Render đã bị xoá vì lệch thực tế) và cập nhật ADR 0011 (vị trí xử lý dữ liệu).

## 7. Câu hỏi mở

1. Danh sách dịch vụ SCP cho phép chính xác là gì? CloudWatch alarms, SNS, SSM, IAM OIDC, CloudFront có được không?
2. Có xin được tăng Lambda concurrency từ 5 không, ai duyệt?
3. Có chấp nhận chuyển server xa Supabase (Ireland), hay chuyển Supabase về châu Á, hay giữ Vercel cho web?
4. Pilot bao nhiêu SV, dùng đồng thời tối đa bao nhiêu?
5. Có cần custom domain (đẹp, ổn định cho Supabase Auth redirect) hay dùng URL `*.lambda-url.ap-southeast-2.on.aws`?

## Nguồn

- [A1] AWS App Runner availability change — https://docs.aws.amazon.com/apprunner/latest/dg/apprunner-availability-change.html ("we decided to close AWS App Runner to new customers"; khuyến nghị ECS Express Mode)
- [L1] Lambda response streaming — https://docs.aws.amazon.com/lambda/latest/dg/configuration-response-streaming.html
- [L2] Function URL invoke mode — https://docs.aws.amazon.com/lambda/latest/dg/config-rs-invoke-furls.html
- [L3] Lambda pricing — https://aws.amazon.com/lambda/pricing/ (bảng giá Arm không tải được)
- [L4] Lambda quotas — https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html
- [L5] Lambda async invocation — https://docs.aws.amazon.com/lambda/latest/dg/invocation-async.html
- [N1] Nitro AWS Lambda preset — https://nitro.build/deploy/providers/aws
- [S1] Parameter Store tiers — https://docs.aws.amazon.com/systems-manager/latest/userguide/parameter-store-advanced-parameters.html
- [S2] Secrets Manager pricing — https://aws.amazon.com/secrets-manager/pricing/
- [C1] CloudWatch pricing — https://aws.amazon.com/cloudwatch/pricing/ (bảng giá logs đầy đủ bị cắt; giá lấy từ ví dụ)
- Chưa đọc: trang giá Fargate, Lightsail, Amplify, ECR; tài liệu Nitro về phục vụ static assets trên Lambda.
