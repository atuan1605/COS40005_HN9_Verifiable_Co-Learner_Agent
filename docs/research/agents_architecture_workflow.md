# Kiến trúc và luồng agent: Teacher + Co-learner

> Ghi chú nghiên cứu, ngày 2026-11-30; cập nhật cùng ngày với các quyết định đã chốt qua phiên grilling (mục 4).
> Chưa thay đổi code. Đây là thiết kế đã thống nhất, chưa phải ADR.
> Thuật ngữ: agent trước đây tên **Mai** (Deskmate) nay gọi thẳng là **Co-learner**. Bảng hiện trạng ở mục 1 vẫn dùng tên cũ vì mô tả code hiện có.

## 1. Hiện trạng (đã đọc trong code)

| Khía cạnh | Hiện nay | Nguồn |
| --- | --- | --- |
| Định nghĩa | Mai là **Deskmate agent**, "ngang trình độ sinh viên", chỉ được hỏi câu hỏi kiểu bạn học hoặc bày tỏ sự bối rối; không thấy hint hay misconception response | `CONTEXT.md:29-31` |
| Co-learner agent | Là cả sản phẩm (Teacher + Deskmate trong VerifyShield) | `CONTEXT.md:33-34` |
| Bảng vai trò | `deskmate: ['peer_question', 'share_confusion']`; Teacher có 9 move | `web/server/agents/role-table.ts:8-24` |
| Move contract | Một schema zod chung cho mọi move; vai trò do VerifyShield xét (ADR 0003) | `web/server/agents/moves.ts:18-41`, `docs/adr/0003-...md:3` |
| Prompt | Persona "You are Mai, the Deskmate…", propose/render chỉ peer question | `web/server/agents/prompts.ts` (`deskmatePersona`, `deskmateProposeInstructions`, `deskmateRenderInstructions`) |
| Context | `DeskmateContext` chỉ có đề bài, draft, run output, submission, conversation, quiz không có lời giải thích; **không** có learning pattern, plan, study suggestion | `web/server/agents/contexts.ts:89-96`, ghi chú ở `:62-86` |
| Interface | `Agents { teacher: Teacher; deskmate: Agent<DeskmateContext> }`; Deskmate không có tools, không lập plan | `web/server/agents/agents.ts:5-26` |
| Điều phối turn | Teacher và Mai **propose song song**; Teacher được xét và stream trước, rồi mới đến Mai. Mỗi bên tự nói thẳng với sinh viên | `web/server/turn/handle-turn.ts:878-1000` |
| Addressed agent | `@Teacher`/`@Mai`; không nêu tên thì cả hai trả lời, Teacher trước | `CONTEXT.md:248-250`, `handle-turn.ts:493-526` |
| Phát hiện lỗi hiện có | **Quy tắc tất định**, không phải LLM: `showsCodeMisconception` đối chiếu code với *một* misconception module khai báo (6 check: `accumulator_reset`, `index_from_one`…) | `web/server/turn/code-findings.ts:1-30`, `handle-turn.ts:1783-1796` |
| Student model | Evidence (kết quả submission đã chạy sandbox), mastery được lưu và tính lại (ADR 0002, 0005, 0008); `LearningPattern` = `weakSpots`, `recurringErrors`, `exerciseAttempts`, `hintRungs`, `materialsSeconds`, là hàm thuần của bản ghi | `web/server/student-model/*`, `web/server/learning-pattern/index.ts:1-40` |
| VerifyShield với misconception | Teacher chỉ được `address_misconception` cho misconception mà code/quiz *đã thể hiện* (`MISCONCEPTION_SHOWN`) | `web/server/verify-shield/decide.ts:373-392` |

Nhận xét chính: hệ thống **đã có** một "bộ phân tích lỗi" tất định (code-findings + learning-pattern) cấp cho Teacher. Mai hiện không đóng góp gì vào chẩn đoán; Mai chỉ là persona xã hội.

## 2. Cơ sở từ tài liệu gốc

- **Kiến trúc ITS kinh điển** gồm domain model, student (learner) model, tutor (pedagogical) model và giao diện. VanLehn (2006) mô tả hành vi tutoring qua *outer loop* (chọn bài kế tiếp) và *inner loop* (phản hồi theo từng bước giải: đánh giá bước, chẩn đoán, gợi ý). Nguồn: VanLehn, K. (2006). *The Behavior of Tutoring Systems*. IJAIED 16(3). https://doi.org/10.3233/IRG-2006-16(3)02 (bản mở: https://www.public.asu.edu/~kvanlehn/Stringent/PDF/06IJAIED_KVL.pdf).
  → Ánh xạ: Co-learner = phần **chẩn đoán của inner loop** + cập nhật student model; Teacher = **pedagogical model** (quyết định hint/giải thích) và outer loop (plan, advance).
- **Bug library / chẩn đoán misconception**: BUGGY mô hình hoá lỗi có hệ thống như "bug" trong thủ tục đúng, chẩn đoán bằng cách tìm bug khớp với câu trả lời. Brown, J. S. & Burton, R. R. (1978). *Diagnostic Models for Procedural Bugs in Basic Mathematical Skills*. Cognitive Science 2(2). https://doi.org/10.1207/s15516709cog0202_4.
  → Ánh xạ: `misconceptionResponses` + `CodeMisconception.checks` trong course spec **chính là bug library**. Co-learner nên chọn từ thư viện này, không tự đặt tên misconception mới.
- **Knowledge tracing**: Corbett & Anderson (1994), *Knowledge tracing: Modeling the acquisition of procedural knowledge*. UMUAI 4. https://doi.org/10.1007/BF01099821. Mastery hiện tại (ADR 0008) đã đóng vai trò này; Co-learner không nên ghi đè mastery (giữ ADR 0002: evidence là kết quả sandbox).
- **Phân loại lỗi người mới học lập trình**: Altadmri & Brown (2015), *37 Million Compilations: Investigating Novice Programming Mistakes in Large-Scale Student Data*. SIGCSE. https://doi.org/10.1145/2676723.2677258 — phân biệt lỗi cú pháp, ngữ nghĩa/kiểu, logic. Qian & Lehman (2017), *Students' Misconceptions and Other Difficulties in Introductory Programming: A Literature Review*. ACM TOCE 18(1). https://doi.org/10.1145/3077618 — tách *knowledge* (syntactic/conceptual/strategic) khỏi nguyên nhân.
  → Gợi ý taxonomy `errorKind`: `syntax`, `runtime`, `logic`, `misconception` (trỏ bug library), `strategy` (cách tiếp cận), `slip` (sơ suất).
- **Mẫu đa tác tử LLM (Anthropic)**, đã đọc trực tiếp:
  - *Building effective agents* (https://www.anthropic.com/engineering/building-effective-agents): "find the simplest solution possible, and only increasing complexity when needed"; orchestrator-workers = "a central LLM … delegates them to worker LLMs, and synthesizes their results"; workflow phù hợp khi các bước dự đoán được.
  - *How we built our multi-agent research system* (https://www.anthropic.com/engineering/multi-agent-research-system): subagent là "filter" trả về kết quả **cô đọng** cho lead agent; multi-agent tốn ~15× token so với chat; chạy đồng bộ có thể chặn cả hệ thống; mỗi subagent cần mục tiêu, **định dạng đầu ra**, công cụ và ranh giới rõ.
- **Framework thực dùng trong repo**: Vercel AI SDK `ai` ^7 + `@ai-sdk/openai-compatible` (`web/package.json`). Structured output theo schema zod (đã dùng cho `proposalSchema`): https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data (chưa fetch trong phiên này).

> Lưu ý: các bài báo học thuật được trích từ DOI chuẩn, chưa mở lại toàn văn trong phiên này; hai bài Anthropic đã được đọc trực tiếp.

## 3. Kiến trúc đã chốt

### 3.1 Vai trò

- **Teacher**: agent **duy nhất** nói chuyện với sinh viên, và là agent duy nhất giải thích lỗi với sinh viên (move `explain_mistake`). Role table của Teacher không đổi.
- **Co-learner** (bỏ tên Mai, bỏ khái niệm Deskmate): agent trung gian giữa sinh viên và Teacher. Co-learner thu thập lỗi, phân tích lỗi và báo cho Teacher. Đây là **novelty** của hệ thống so với các hệ thống dạy học khác. Co-learner **không nói với sinh viên**.
- Co-learner là **một lời gọi LLM trả về structured output** (một bước workflow, không phải agent tự do), theo nguyên tắc "start simple" của Anthropic.
- **Bằng chứng tất định** (sandbox cho biết test nào fail, đáp án quiz) vẫn là nguồn sự thật. Co-learner chỉ bổ sung phần giải thích (lỗi logic, strategy) mà test không bắt được. Thư viện misconception và check tĩnh bị loại bỏ, xem [pedagogy.md](pedagogy.md) mục 3.
- Bỏ **Deskmate switch** và **Addressed agent** (`@Mai`): sinh viên chỉ chat với Teacher.

### 3.2 Khi nào Co-learner chạy

| Sự kiện | Cách chạy |
| --- | --- |
| Submit sai, run lỗi, trả lời quiz sai | **Đồng bộ**, trước khi Teacher propose; Teacher phản hồi theo chẩn đoán ngay trong turn |
| Tin nhắn chat có chứa code hoặc câu trả lời | **Bất đồng bộ** sau turn; Teacher đọc kết quả ở turn sau |
| Tin nhắn chat khác | Không chạy |

- **Timeout 5 giây.** Khi timeout hoặc khi VerifyShield chặn analysis, Teacher vẫn trả lời dựa trên test fail và feedback của giảng viên, sinh viên không thấy lỗi. Log ghi lại kết quả.

### 3.3 Hợp đồng dữ liệu

```ts
// Một lỗi quan sát được, gắn với bằng chứng cụ thể.
interface MistakeRecord {
  id: string
  studentId: string
  moduleId: string
  exerciseId: string | null
  source: 'submission' | 'run' | 'quiz_answer' | 'student_message'
  evidenceRef: string            // id submission / quiz answer / message
  errorKind: 'syntax' | 'runtime' | 'logic' | 'concept' | 'strategy' | 'slip'
  detectedBy: 'rule' | 'co_learner'
  observation: string            // điều đã thấy, ngắn, không chứa lời giải
  confidence: 'low' | 'medium' | 'high'
  recordedAt: string
}

// Kết quả Co-learner trả cho Teacher trong turn (ngắn gọn, đóng vai "filter" như subagent).
interface MistakeAnalysis {
  mistakes: MistakeRecord[]       // tối đa ~3
  pattern: 'new' | 'recurring' | 'resolved' | null
  suggestedFocus: 'syntax_fix' | 'concept' | 'strategy' | 'none'
}
```

VerifyShield có thêm quy tắc mới (tất định) để kiểm tra analysis:
- `evidenceRef` phải tồn tại và thuộc về sinh viên đó.
- `observation` không được chứa code lời giải (tái dùng kiểm tra leak).

### 3.4 Lưu trữ và student model

- Thêm bảng append-only `mistake_records`. `learning-pattern/gather.ts` đọc bảng này để tính `recurringErrors`.
- **Không** đổi mastery: evidence vẫn là kết quả sandbox (ADR 0002, 0008).

### 3.5 Giao diện

- **Sinh viên** chỉ thấy **tín hiệu loading theo từng bước** trong thanh chat, ví dụ "Running tests…" → "Co-learner is talking to Teacher…" → Teacher stream câu trả lời. Sinh viên không có màn hình xem mistake records. Khi Co-learner lỗi hoặc timeout, loading chuyển thẳng sang Teacher.
- **Lecturer** xem mistake records **theo từng sinh viên** (ở trang chi tiết sinh viên) và **tổng hợp theo module** (ở tab Insights; bản tổng hợp chỉ hiện số đếm, ví dụ các lỗi phổ biến nhất). Lecturer cũng xem được log của Co-learner. Điểm này cần ghi trong ADR, vì nó mở rộng ADR 0013 (trước đây lecturer chỉ được xem mastery) và liên quan đến ADR 0009, 0011.
- **Tin nhắn cũ của Mai** được giữ ở chế độ chỉ đọc, hiển thị nhãn "(trợ lý cũ)". Không viết migration xoá.

### 3.6 Log

Mỗi lần Co-learner chạy, log ghi:
- thời gian của từng bước,
- số token,
- kết quả (`ok` / `timeout` / `blocked`),
- `MistakeAnalysis` **đã qua kiểm tra**.

Log **không** lưu full prompt, vì prompt chứa code và tin nhắn của sinh viên. Admin và lecturer đều xem được log.

### 3.7 Chi phí

Lời gọi Co-learner được tính vào giới hạn ngày như **chi phí (token) của chính turn đó**, không trừ thêm một turn. Như vậy sinh viên không bị "phạt" vì làm sai.

### 3.8 Cấu hình LLM (admin)

- Hiện tại admin lưu **một** `ModelSettings` (provider, apiKey, baseUrl, modelName). Trên production, địa chỉ bị khoá ở `https://api.deepseek.com` (`web/server/language-model/model-choice.ts`).
- Thêm lựa chọn **"Dùng chung"** (mặc định) hoặc **"Riêng từng agent"**. Ở chế độ riêng, **chỉ `modelName`** khác nhau giữa các agent (Teacher, Co-learner). Provider, key và địa chỉ vẫn dùng chung, nên vẫn giữ khoá DeepSeek.
- Test connection kiểm tra model của từng agent. Cấu hình chỉ lưu được khi tất cả các model đều kiểm tra đạt.

### 3.9 Luồng turn

```mermaid
sequenceDiagram
  actor S as Student
  participant UI as Chat UI (loading)
  participant T as turn/handle-turn
  participant R as Sandbox / quiz
  participant C as Co-learner
  participant V as VerifyShield
  participant DB as Storage (mistake_records, log)
  participant P as learning-pattern
  participant Te as Teacher

  S->>T: submit / run / quiz / message
  T-->>UI: "Running tests…"
  T->>R: chạy sandbox, check tĩnh
  R-->>T: test fail / đáp án sai + test feedback
  alt sự kiện lỗi mới (submit/run/quiz)
    T-->>UI: "Co-learner is talking to Teacher…"
    T->>C: analyse(evidence, testFeedback, learningPattern) [timeout 5s]
    C-->>T: MistakeAnalysis | timeout
    T->>V: kiểm tra analysis
    V-->>T: allow / trim / block
    T->>DB: append MistakeRecord(s) + log
  end
  T->>P: gather (đọc mistake_records)
  T->>Te: propose(context + mistakeAnalysis?)
  Te-->>T: move
  T->>V: decide(move)
  V-->>T: verdict
  T-->>S: stream lời Teacher
  opt tin nhắn chat có code/câu trả lời
    T--)C: phân tích bất đồng bộ sau turn
    C--)DB: append MistakeRecord + log
  end
```

## 4. Quyết định đã chốt (grilling 2026-11-30)

1. Bỏ tên Mai và Deskmate, gọi thẳng là **Co-learner**. Đây là novelty của dự án. Giữ nguyên tên dự án.
2. Co-learner **không nói** với sinh viên.
3. Chấp nhận độ trễ ở turn submit, nhưng phải hợp lý: timeout 5 giây, có log và loading theo từng bước.
4. Sinh viên chỉ thấy loading signal ("Co-learner is talking to Teacher…"), không xem được mistake records.
5. Chạy đồng bộ cho submit, run và quiz; chạy bất đồng bộ cho tin nhắn chat có code hoặc câu trả lời.
6. Lecturer xem mistake records theo từng sinh viên và bản tổng hợp theo module (tab Insights, chỉ số đếm). Lecturer và admin xem được log.
7. Log ghi số liệu và analysis đã kiểm tra, không lưu full prompt.
8. Lời gọi Co-learner tính vào giới hạn ngày như chi phí của cùng turn đó.
9. Bỏ Deskmate switch và `@Mai`; sinh viên chỉ chat với Teacher.
10. Admin chọn LLM dùng chung (mặc định) hoặc riêng từng agent (chỉ khác `modelName`). Test connection kiểm tra từng agent.
11. Tin nhắn cũ của Mai giữ ở chế độ chỉ đọc, nhãn "(trợ lý cũ)".
12. Khi timeout hoặc bị chặn, Teacher trả lời dựa trên test fail và feedback, sinh viên không thấy lỗi.

## 5. Các câu từng để quyết sau (đã chốt, xem [pedagogy.md](pedagogy.md))

1. `MistakeRecord` **không còn `misconceptionId`**. Weakness tính theo module, mọi lỗi đều đếm ("sai là sai").
2. **Loại bỏ thư viện misconception**, thay bằng feedback theo test và phương án quiz. Move `address_misconception` đổi thành `explain_mistake`, luật `MISCONCEPTION_SHOWN` đổi thành `MISTAKE_SHOWN` (lượt đó có test fail hoặc quiz sai). Chẩn đoán của Co-learner không làm luật này đúng.
3. Bỏ check tĩnh `code-findings.ts`. Câu hỏi "phạm vi misconception" không còn cần nữa.
4. Resolved được đánh dấu bằng rule tất định (đúng ở cùng exercise hoặc câu hỏi), không gọi LLM.

## 6. Ảnh hưởng tới C4 và CONTEXT.md

- **CONTEXT.md**:
  - Định nghĩa lại **Co-learner agent**: agent chẩn đoán lỗi, trung gian giữa sinh viên và Teacher, không nói với sinh viên.
  - Bỏ **Deskmate agent**, **Deskmate switch** và **Addressed agent**.
  - Thêm **Mistake record** và **Mistake analysis**.
  - Xem lại mục `_Avoid_` của Teacher (đang cấm "assistant") và câu "the Deskmate never hears it" ở mục **Study suggestion**.
- **C4 Level 3** (`docs/c4/03-components/server/`): cập nhật `06-agents.md`, `02-turn.md`, `03-verify-shield.md`, `05-student-model.md`, `16-learning-pattern.md`, `08-storage.md`, cùng phần admin (cấu hình LLM theo agent) và insights. Level 1 và Level 2 gần như không đổi.
- **ADR mới**: "Co-learner chẩn đoán, Teacher dạy". Liên quan đến ADR 0002, 0003 và 0013 (lecturer xem mistake records).
- **Code bị ảnh hưởng**:
  - `agents/*`: role-table, prompts, contexts, agents, fake-agents.
  - `turn/handle-turn.ts`: bỏ propose song song, bỏ `@Mai`, bỏ `tracedAgent('deskmate', …)`.
  - `verify-shield`, `learning-pattern`, `storage`.
  - `language-model` và `admin`: cấu hình model theo agent.
  - UI chat: loading theo từng bước, bỏ portrait và switch.
  - Lecturer insights.
  - Injection suite.

## 7. Rủi ro

- **Chẩn đoán của LLM có thể sai hoặc bịa**: giảm rủi ro bằng cách bắt buộc có `evidenceRef`, cho VerifyShield kiểm tra, và không để chẩn đoán ảnh hưởng đến mastery.
- **Lộ lời giải qua kênh nội bộ**: `observation` có thể chứa code đúng và Teacher chép lại cho sinh viên. Cần thêm quy tắc kiểm tra leak cho analysis.
- **Prompt injection** qua code hoặc tin nhắn của sinh viên khi đưa vào Co-learner: tái dùng `asData`/`dataRule` (`prompts.ts`) và mở rộng injection suite.
- **Độ trễ và chi phí** (theo Anthropic, hệ multi-agent tốn khoảng 15 lần token): chỉ gọi khi có tín hiệu lỗi, timeout 5 giây, và có thể dùng model nhỏ hơn qua cấu hình riêng.
- **Trùng lặp** với test feedback và learning-pattern: phân vai rõ ràng, test là nguồn sự thật, Co-learner chỉ giải thích bổ sung.
- **Quyền riêng tư**: lecturer xem được mistake records và log, nên log không được chứa full prompt.
- **Khối lượng thay đổi lớn ở tài liệu và test**: role table, fake agents, các injection case, decision log trace.
