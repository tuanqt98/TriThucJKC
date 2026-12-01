# Biên soạn tài liệu và lịch sử phiên bản

Ưu tiên 3, migration `011`, ngày 01/12/2026. Áp dụng cho tài liệu nội quy trong `/workspace` và thư viện `/documents`.

## Sử dụng

1. Tạo bản nháp loại Tài liệu trong **Biên soạn**, mở bản nháp để chỉnh sửa.
2. Chọn loại: Nội quy chung, Quy trình, An toàn hoặc Biểu mẫu. Tài liệu cũ giữ trạng thái chưa phân loại đến khi tác giả chủ động tạo bản mới.
3. Nhập ngày hiệu lực theo giờ Việt Nam và ghi chú thay đổi. Để trống ngày để dùng thời điểm HR phê duyệt. Không tự điền ngày giả cho dữ liệu cũ.
4. Thêm/xóa mục, đổi tiêu đề, đưa mục lên/xuống và xem trước. Tên mục phải khác nhau; tối đa 50 mục. Thứ tự lưu riêng nên không phụ thuộc cách PostgreSQL sắp xếp khóa JSON.
5. Lưu nội dung trước khi tải/xóa tệp. Ảnh PNG/JPEG hoặc PDF tối đa 10 MiB được quét ClamAV. Chọn mục hiển thị cho ảnh rồi lưu; ảnh/tệp luôn cần đăng nhập và quyền xem phiên bản.
6. Gửi duyệt bản đã lưu. HR đúng phạm vi phê duyệt tài liệu; tác giả không tự duyệt. Bản đã gửi/đã ban hành không sửa hay xóa tệp được. Tạo phiên bản mới để thay đổi.
7. Thư viện có các tab loại tài liệu và bộ lọc Đang hiệu lực/Sắp hiệu lực. Trang chi tiết có **Lịch sử phiên bản**: thời điểm ban hành, hiệu lực, ghi chú và mở lại nội dung từng bản đã duyệt.

Ngày hiệu lực tương lai không trì hoãn thao tác ban hành: phiên bản mới trở thành bản hiện hành ngay khi được duyệt, có nhãn Sắp hiệu lực và chưa cho xác nhận đã đọc. Hệ thống chưa tự giữ phiên bản trước làm bản hiện hành đến ngày tương lai. ACK cũ vẫn gắn đúng phiên bản cũ; không được chuyển sang phiên bản mới.

## Quyền, dữ liệu và API

- Phân loại, ngày hiệu lực, thứ tự và ghi chú nằm trên từng phiên bản. Bản nháp mới sao chép loại/thứ tự của bản trước; ngày hiệu lực và ghi chú cần nhập lại. Tệp không tự sao chép sang phiên bản mới; tệp bản cũ tiếp tục thuộc bản cũ.
- `GET /api/v1/document-categories`, `GET /documents?categoryId=…`, `GET /documents/{id}/versions` (phân trang) và `GET /documents/{id}/versions/{versionId}`. Lịch sử chỉ gồm phiên bản đã duyệt trong ACL/RLS, không lộ bản nháp; TECH_ADMIN không có quyền vượt nội dung.
- `PUT /api/v1/workspace/contents` nhận thêm `category_id`, `effective_at`, `section_order`, `change_note`, `attachment_sections`. Bỏ qua trường metadata thì giữ giá trị; null xóa loại/ngày. Lưu nội dung và vị trí ảnh trong cùng giao dịch có kiểm tra revision.
- `DELETE /api/v1/attachments/{id}?revision=N` chỉ cho tác giả đang hoạt động, phiên bản DRAFT, CSRF hợp lệ. Tăng revision và ghi audit `FILE_REMOVED_FROM_DRAFT`. Revision cũ/trạng thái đã gửi trả 409; người không có quyền nhận 404.
- Xóa tệp là xóa mềm: biến mất khỏi danh sách, không còn tải được, nhưng dữ liệu riêng tư vật lý còn trong storage và bản sao lưu. Chưa có tác vụ thu gom/xóa vật lý tự động. Không xóa tệp lịch sử đã ban hành.
- Danh mục bốn loại mặc định chưa có giao diện quản trị/tùy biến. Chưa có so sánh khác biệt hai bản hoặc trình soạn rich text.

## Nâng cấp và khôi phục

Dừng ghi API/worker, sao lưu DB cùng private files theo [runbook](STAGING_RUNBOOK.md), chạy `alembic upgrade head` bằng owner, provision lại runtime, rồi khởi động image API/web mới. Readiness yêu cầu head `011`. Không dùng owner làm tài khoản API. Migration không cấp vai trò hay thay đổi tài khoản thật.

Downgrade về `010` phục hồi workflow cũ và bỏ metadata mới; mất thông tin loại/thứ tự/ghi chú mới. Cột `attachments.deleted_at` và chính sách chặn tệp đã xóa được giữ để không làm sống lại tệp sau rollback; loại mặc định được giữ. Khi cần giữ toàn bộ dữ liệu mới, ưu tiên restore backup vào project/volume rỗng, kiểm chứng rồi mới chuyển dịch vụ. Không stamp head để bỏ qua lỗi.

Kiểm thử bao gồm bất biến bản ban hành, ACL lịch sử, ACK trước ngày hiệu lực, vị trí ảnh, xóa tệp với CSRF/revision/quyền và chặn xóa sau gửi/ban hành; Playwright desktop/mobile kiểm tra biên soạn, ảnh, lịch sử và xóa tệp bản nháp bài viết.
