# Tìm kiếm theo máy và đào tạo đa phương tiện

Ưu tiên 6–7, migration `014`–`015`.

## Sử dụng

- Quản trị kỹ thuật vào `/admin/taxonomy` để thêm thẻ hoặc thiết bị, chọn công đoạn của máy. Danh mục chỉ thêm mới; mã máy duy nhất, thẻ trùng tên không dấu được dùng lại.
- Tác giả vào `/workspace`, chọn bản nháp, gắn thiết bị và các thẻ, lưu rồi gửi duyệt. Bản đã ban hành giữ nguyên phân loại; phiên bản mới kế thừa để chỉnh sửa. Tài liệu có cùng các trường này trong trình biên soạn tài liệu.
- `/knowledge` và `/documents` tìm không phân biệt dấu tiếng Việt, lọc thiết bị/thẻ, công đoạn hoặc các bộ lọc hiện có. API `/api/v1/library` trả một trang cùng tổng số và danh mục lọc trong một snapshot SQL. Không tải toàn bộ nội dung về trình duyệt để phân trang.
- `/learning/manage`: mỗi bài có thời lượng dự kiến theo phút. Dán đường dẫn vào **Link YouTube** rồi lưu để phát video nhúng trong bài. Thiết bị học cần kết nối được với YouTube và video cần cho phép nhúng. Lưu khóa học trước khi tải ảnh JPEG/PNG, PDF hoặc video MP4/WebM vào bài. Ảnh hiển thị trực tiếp, video phát bằng trình duyệt, PDF có liên kết tải riêng tư.
- Trưởng bộ phận duyệt khóa rồi giao người học/bộ phận với **Mở học từ** và **Hạn hoàn thành**. Trước lịch mở, người học thấy lịch và thời lượng, chưa xem nội dung/tệp, đánh dấu hoàn thành hoặc làm bài thi. Không nhập thời điểm mở sau hạn hoàn thành.
- Khi hoàn thành tất cả bài và thi đạt, người học bấm **Nhận chứng nhận hoàn thành**. Chứng nhận lưu tên học viên, khóa, phiên bản, điểm, thời điểm hoàn thành/cấp và mã riêng; có **In / Lưu PDF** qua trình duyệt. Chỉ học viên và trưởng bộ phận đúng phạm vi xem được.

## Tốc độ và quyền

PostgreSQL có cột tìm kiếm chuẩn hóa tiếng Việt và GIN trigram cho tiêu đề/nội dung phiên bản đã duyệt, chỉ mục mã bài, thiết bị và thẻ theo phiên bản. Tìm theo từng từ, tối đa 8 từ và 200 ký tự; SQL bind tham số, ký tự `%`, `_` được escape. Các API tra cứu cũ dùng chung điều kiện tìm kiếm mới.

Mọi kết quả, tổng số và facet đều giới hạn bởi ACL/RLS hiện có. TECH_ADMIN chỉ quản trị danh mục, không có quyền mặc định đọc nội dung hoặc học liệu. Phân trang dùng offset và thứ tự ổn định; trang vượt tổng được kẹp về trang cuối. Đây chưa phải benchmark dữ liệu production: kiểm thử hồi quy gồm 2.100 bài, chỉ mục được kiểm tra bằng EXPLAIN và kết quả trả đúng một trang.

Tệp nằm ngoài public webroot, dùng khóa ngẫu nhiên, kiểm tra MIME/định dạng, checksum và ClamAV trước khi lưu. Ảnh/PDF được chuẩn hóa và quét cả trước/sau chuẩn hóa, tối đa 10 MiB. Video tối đa 50 MiB, kiểm tra chữ ký container và quét mã độc; hỗ trợ HTTP Range. Tệp chỉ mở qua API có xác thực theo phiên bản khóa được giao. Xóa khỏi bản nháp là xóa mềm; fork sao chép liên kết học liệu sang phiên bản mới, không sửa tệp của phiên bản cũ.

## Giới hạn hiện tại

- Không chuyển mã/nén video, không bảo đảm mọi codec trong MP4/WebM phát được trên mọi trình duyệt. Nên dùng MP4 H.264 hoặc WebM VP9 phù hợp thiết bị. Video nhúng lưu trên YouTube và quyền xem trên YouTube do chủ video quản lý. JKC chưa hỗ trợ tạo phụ đề tự động.
- Thời lượng là ước tính do tác giả nhập, chưa đo thời gian xem hay bắt buộc xem hết video.
- Lịch nằm trên thẻ khóa học và trang học; chưa có lịch tuần/tháng hay lớp trực tiếp. Lịch được lưu lúc giao mới. Giao lại cùng người và phiên bản không ghi đè lịch/tiến độ cũ.
- Chứng nhận là hoàn thành đào tạo nội bộ, không phải chứng chỉ được công nhận bên ngoài, chưa ký số hay cung cấp xác minh công khai. Bản PDF dùng chức năng in của trình duyệt.
- Tìm kiếm chưa OCR ảnh/PDF hoặc lời thoại video. Danh mục thẻ/thiết bị là từ điển chung cho tài khoản đã đăng nhập, không phải tên thiết bị bí mật theo ACL.

## Vận hành

Sao lưu DB và private files, dừng API/notifications, chạy migration head `015` và provision runtime bằng service `migrate`, sau đó khởi động API/web mới. Readiness yêu cầu `015`. Proxy cho phép body 53 MB để chứa video 50 MiB và multipart; API vẫn giới hạn các upload tài liệu cũ theo cấu hình 10 MiB, chỉ endpoint học liệu có giới hạn video mới.

Rollback `015` làm mất metadata học liệu, lịch, thời lượng và chứng nhận mới; rollback `014` làm mất phân loại thiết bị/thẻ theo phiên bản và chỉ mục tìm kiếm. Không downgrade dữ liệu đang cần giữ. Khôi phục cả DB và private files từ cùng bộ backup cùng với image tương ứng; xem [runbook staging](STAGING_RUNBOOK.md).

## Kiểm thử

- API: tìm không dấu, nhiều trang, lọc thẻ/máy, kế thừa phân loại, không lộ tổng/facet khác bộ phận; EXPLAIN GIN với 2.100 bài.
- Học liệu: giữ ID bài sau sửa, fork/xóa mềm độc lập, chặn admin kỹ thuật, tệp bản ban hành không sửa qua API, quét mã độc/CSRF, video vượt 10 MiB và tải Range.
- Lịch/chứng nhận: RLS giấu bài chưa mở, API chặn thi/tiến độ trước lịch, chỉ cấp sau học đủ và thi đạt; cấp lặp trả cùng mã, lịch sử bất biến và quyền trưởng bộ phận.
- Playwright desktop/mobile: quản trị danh mục, biên soạn phân loại, tìm/phân trang qua server; tải ảnh/PDF/WebM, thời lượng, lịch mở và chứng nhận in.
- Migration trên DB riêng: head → 003 → head → base → head; restore kiểm tra fingerprint đủ 45 bảng.
