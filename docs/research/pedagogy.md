# Mô hình sư phạm: lỗi, weakness và nguồn nội dung khóa học

> Ghi chú nghiên cứu, 2026-11-30, chốt qua phiên grilling. Chỉ là thảo luận, chưa implement.
> Kiến trúc agent nằm ở [agents_architecture_workflow.md](agents_architecture_workflow.md). Agentic RAG sẽ có một file research riêng.

## 1. Lỗi và weakness: "sai là sai"

### 1.1 Hiện trạng

Trong code hiện tại, `WeakSpot` được tính theo `misconceptionId` (`web/server/learning-pattern/index.ts:7-11, 87-102`). Chỉ hai nguồn được đếm:
- các `findings` mà rule tĩnh bắt được trong submission;
- câu trả lời quiz sai rơi vào phương án có gắn misconception.

Câu trả lời quiz sai mà phương án đó không gắn misconception thì không được tính, như code đã ghi: *"A wrong answer with no misconception named is a weak spot of nothing"* (`learning-pattern/gather.ts:52`). Submission sai mà rule không bắt được gì thì chỉ vào `recurringErrors`.

Như vậy, weakness đang bị bó theo thư viện misconception. Có những lần sinh viên sai thật nhưng không được tính vào weakness.

### 1.2 Quyết định

1. **Bỏ `misconceptionId` khỏi `MistakeRecord` và khỏi cách tính weakness.** Thư viện misconception cũng bị **loại bỏ hẳn**, thay bằng feedback theo test (xem mục 3).
2. **Weak spot được tính theo module**, có chi tiết theo exercise và câu quiz. Không cần thêm thẻ khái niệm vào course spec.
3. **Mọi lỗi nặng như nhau.** Mỗi lần submit sai, run lỗi, quiz sai hay chẩn đoán từ chat đều đếm 1, kể cả `syntax` và `slip`. `errorKind` vẫn được ghi lại, nhưng chỉ để Teacher và lecturer xem phân loại, không dùng làm trọng số.
4. **Mỗi sự kiện sai chỉ đếm đúng 1.** Một submission sai có thể sinh ra nhiều tín hiệu: kết quả sandbox fail (test nào fail) và chẩn đoán của Co-learner. Các `MistakeRecord` đi kèm chỉ là chi tiết giải thích cho lần sai đó, không đếm thêm.
5. **Weakness tách khỏi mastery.** Mastery chỉ dựa trên evidence từ sandbox (ADR 0002, 0008). Weakness chỉ dùng để Teacher chọn trọng tâm và để lecturer xem.

### 1.3 Resolved

- Resolve bằng **rule tất định**, không gọi LLM. Khi sinh viên submit đúng hoặc trả lời quiz đúng ở **cùng exercise hoặc câu hỏi**, các lỗi trước đó của exercise hoặc câu hỏi ấy chuyển thành resolved.
- Weak spot chỉ đếm những lỗi **chưa resolved**.
- Không giảm dần theo thời gian (decay). Việc resolve lỗi đã đủ để làm "sạch" module.
- Giá trị `MistakeAnalysis.pattern = 'resolved'` lấy từ rule này. Co-learner không cần chạy khi sinh viên làm đúng.

### 1.4 Ngưỡng và plan trigger

- Một **module là weak spot** khi có **từ 2 lỗi chưa resolved trở lên**.
- Đổi plan trigger `'misconception'` (`learning-plan/progress.ts:25, 83`) thành **`'repeated_mistakes'`**: kích hoạt khi một module chạm ngưỡng trên, bất kể loại lỗi.
- Loại bước kế hoạch `misconception` (`learning-plan/types.ts:3`) được thay bằng **`review_mistakes`**, tức là ôn lại các lỗi chưa resolved của module. Bước này do trigger `repeated_mistakes` kích hoạt.

### 1.5 Sinh viên thấy gì

- Sinh viên thấy một **tóm tắt weakness theo module** bằng lời thường, ví dụ "Bạn hay vướng ở Loops (3 lỗi chưa sửa)".
- Sinh viên **không** thấy từng mistake record. Chỉ lecturer xem được, như quyết định trong file kiến trúc.

## 2. Teacher dùng chẩn đoán của Co-learner thế nào

`MistakeAnalysis.suggestedFocus` chỉ là **gợi ý** cho Teacher:

| `suggestedFocus` | Move Teacher nên cân nhắc |
| --- | --- |
| `syntax_fix` | Chỉ ra vị trí lỗi, không sửa giúp |
| `concept` | Giải thích lại khái niệm hoặc hỏi kiểu Socratic |
| `strategy` | Gợi ý cách tiếp cận |
| `none` | Tiếp tục như bình thường |

Teacher vẫn tự chọn move. VerifyShield vẫn xét như cũ, kể cả bậc hint (hint rung) hiện tại.

## 3. Loại bỏ thư viện misconception, thay bằng feedback theo test

### 3.1 Vì sao bỏ

Thư viện misconception (bug library, theo ý tưởng BUGGY) gồm ba phần: `misconceptionResponses`, `codeMisconception` cùng các check tĩnh trong `turn/code-findings.ts`, và `quiz.misconceptions`. Thư viện này:
- **mỏng**: mỗi module chỉ có 1 misconception, cả course chỉ có khoảng 6 check tĩnh, nên hầu hết lỗi không khớp với mục nào;
- **khó viết**: giảng viên phải đặt tên lỗi, viết check phân tích code rồi map sang quiz;
- **thừa** khi weakness đã chuyển sang "sai là sai".

### 3.2 Thay bằng gì

Dùng **feedback gắn trực tiếp vào test và phương án quiz**, cách các MOOC như Helsinki hay CS50 vẫn làm:

```ts
tests: [
  { name: 'empty list', expression: 'total([])', expected: '0',
    feedback: 'Một list rỗng thì tổng là 0. Biến tổng của bạn có được tạo trước vòng lặp không?' },
]
quiz: { choices: [...], feedback: { 0: 'break thoát hẳn vòng lặp, không chỉ bỏ qua lượt hiện tại.' } }
```

- `feedback` là trường **tùy chọn**. Test hoặc phương án nào không có feedback thì Teacher dựa vào chẩn đoán của Co-learner.
- Bằng chứng vẫn tất định: sandbox báo test nào fail, quiz báo sinh viên chọn phương án nào.

### 3.3 Flow

1. Sandbox hoặc quiz cho biết test nào fail hay phương án nào sai, kèm feedback của giảng viên nếu có.
2. Co-learner đọc bằng chứng và feedback, bổ sung `observation` nếu thấy nguyên nhân sâu hơn, rồi gửi `MistakeAnalysis` cho Teacher.
3. Teacher dùng move mới **`explain_mistake`** để giải thích lỗi.
4. VerifyShield áp dụng luật mới **`MISTAKE_SHOWN`**: chỉ cho dùng `explain_mistake` khi lượt đó có test fail hoặc quiz sai thật. Chẩn đoán của Co-learner không làm luật này đúng.

### 3.4 Lỗi mà test không bắt được

Ví dụ code ra kết quả đúng nhưng không đúng cách đề yêu cầu (dùng `sum()` thay vì vòng lặp):
- **Bỏ check tĩnh** (`code-findings.ts`). Co-learner phát hiện những lỗi này, nhưng chẩn đoán chỉ để Teacher tham khảo, không phải bằng chứng.
- Nếu một yêu cầu thực sự quan trọng, giảng viên **viết thêm test** cho nó.

### 3.5 Những gì bị loại bỏ

- `misconceptionResponses`, `codeMisconception`, `quiz.misconceptions` trong course spec (`course/course-spec.ts:16-61`)
- `turn/code-findings.ts`
- move `address_misconception` và luật `MISCONCEPTION_SHOWN` (`verify-shield/decide.ts:373-392`), thay bằng `explain_mistake` và `MISTAKE_SHOWN`
- loại bước kế hoạch `misconception`, thay bằng `review_mistakes`
- `findings` trong `submission-store`
- thuật ngữ **Misconception** trong `CONTEXT.md`, thay bằng **Mistake** và **Test feedback**

## 4. Nguồn nội dung khóa học

### 4.1 Vấn đề

Các module hiện tại (getting-started, variables, conditionals, loops, strings; `web/server/course/modules/`) bị chia quá nhỏ và kiến thức còn nông. Mỗi module chỉ có một đoạn materials (`legacyMaterials`), nên:
- không đủ tài liệu cho Agentic RAG;
- chưa có cảm giác của một môn ở cấp đại học.

### 4.2 Các khóa mở đã xét (giấy phép kiểm tra trên trang gốc, 2026-11-30)

| Khóa | Giấy phép | Nội dung |
| --- | --- | --- |
| University of Helsinki – Python Programming MOOC | CC BY-NC-SA 4.0 ([credits](https://programming-24.mooc.fi/credits)) | 14 phần (1–7 là Introduction to Programming, 8–14 là Advanced). Hệ thống chấm bài Test My Code |
| MIT OCW 6.100L Intro to CS and Programming Using Python (Fall 2022) | CC BY-NC-SA 4.0 ([trang khóa học](https://ocw.mit.edu/courses/6-100l-introduction-to-cs-and-programming-using-python-fall-2022/)) | Lecture notes, video, problem sets, finger exercises |
| Think Python, 3rd ed. (Allen Downey) | CC BY-NC-SA 4.0 ([trang sách](https://allendowney.github.io/ThinkPython/)) | 19 chương dạng Jupyter notebook, có bài tập |
| Harvard CS50P | CC BY-NC-SA 4.0 ([license](https://cs50.harvard.edu/python/license/)) | 10 tuần, 9 problem set, 1 final project |
| OpenStax Introduction to Python Programming | **Chưa xác minh** (không đọc được trang) | — |

Lưu ý: trang Helsinki ghi rằng bản 2024 chỉ mở đến hết năm 2024. Khi lấy nội dung, cần dùng bản mới nhất, hoặc repo nguồn `github.com/rage/programming-24` (chưa kiểm tra).

### 4.3 Quyết định

- **Xương sống khóa học:** phần 1–7 của **Helsinki MOOC**. Thứ tự chủ đề và cấu trúc bài tập có test map tốt sang `ModuleContent` (`exercises` + `tests`). Gộp các module hiện tại thành khoảng **7 module lớn**, đúng chuẩn một môn đại học.
- **Kho tài liệu cho Agentic RAG:** **Think Python (3rd ed.)** và **lecture notes của MIT 6.100L**.

### 4.4 Ràng buộc giấy phép (CC BY-NC-SA 4.0)

- Được dùng cho capstone vì đây là mục đích phi thương mại.
- Phải **ghi nguồn (attribution)** cho tác giả gốc ở mọi nơi dùng nội dung.
- **ShareAlike:** nội dung khóa học mà nhóm chỉnh sửa hoặc dựa vào để viết lại phải phát hành dưới CC BY-NC-SA 4.0. Ràng buộc này áp dụng cho nội dung, không áp dụng cho code của app.
- Nên kiểm tra quy định sở hữu trí tuệ (IP) của trường về capstone. Nếu dự án được thương mại hóa thì phải bỏ hoặc thay phần nội dung này.

### 4.5 Việc cần làm kèm theo (chưa làm)

- **Sửa trang About** (`web/app/pages/home.vue`, các component trong `web/app/components/about/`):
  - thêm mục **Resources / Courses tham khảo**, ghi nguồn và giấy phép của Helsinki MOOC, Think Python và MIT 6.100L;
  - đồng thời bỏ mô tả Deskmate agent và thay bằng **Co-learner** (hiện ở `home.vue:46-49, 62-64`).
- Ghi chú giấy phép cho phần nội dung khóa học trong repo.
- Viết file research riêng về Agentic RAG: cách chunk, index và trích dẫn nguồn.
- Viết lại các module theo xương sống mới.
