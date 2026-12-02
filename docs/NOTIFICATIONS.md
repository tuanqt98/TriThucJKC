# Thông báo trong website và nhắc hạn

Phạm vi: giao đọc/giao học, yêu cầu duyệt nội dung/khóa học, kết quả duyệt nội dung và khóa học. Đây là thông báo trong website; chưa gửi email, SMS hoặc push khi đóng trình duyệt.

## Hành vi

- Chuông trên desktop/mobile hiển thị số chưa đọc; mở hộp thư để lọc chưa đọc, phân trang, mở công việc và đánh dấu từng thông báo hoặc tất cả đã đọc.
- Frontend cập nhật mỗi 30 giây khi tab hiển thị, khi quay lại tab và khi mở chuông. Cần đăng nhập để xem.
- Sự kiện được ghi cùng transaction giao việc/duyệt, không để lại thông báo khi transaction thất bại. Unique key chống trùng khi retry.
- Service `notifications` kiểm tra hạn mỗi 5 phút, kể cả khi không có ai mở website. Nhắc một lần trong 24 giờ trước hạn và một lần khi quá hạn cho mỗi nhiệm vụ/hạn. Không có deadline thì không nhắc.
- Khi hoàn thành, nhắc hạn tự ẩn; thông báo giao việc vẫn giữ làm lịch sử. Nhắc sắp hạn tự ẩn khi đã quá hạn. Yêu cầu duyệt ẩn khi không còn chờ duyệt.
- Quyền xem được kiểm tra lại theo tài khoản, vai trò/bộ phận và tài nguyên hiện tại. Quản trị kỹ thuật không được đọc hộp thư của người khác. Nội dung đã thu hồi/không còn quyền xem không xuất hiện trong số đếm hoặc danh sách.
- Migration `009` thêm thông báo cho các nhiệm vụ đã giao và yêu cầu duyệt còn tồn tại. Các phiên bản cũ của tài liệu không tạo nhắc đọc nếu không còn là bản hiện hành.

## API

| Method | Đường dẫn | Mục đích |
|---|---|---|
| GET | `/api/v1/notifications?page=1&pageSize=20&unreadOnly=false` | Danh sách, tổng và số chưa đọc trong quyền hiện tại |
| POST | `/api/v1/notifications/{id}/read` | Đánh dấu đã đọc, idempotent; ID ngoài quyền trả 404 |
| POST | `/api/v1/notifications/read-all` | Đánh dấu mọi thông báo đang được quyền xem |

POST yêu cầu session, Origin và CSRF như các API hiện hành. Không có API cho người dùng tự tạo/gửi thông báo đến người khác. Runtime chỉ có SELECT và UPDATE(read_at), không được sửa người nhận/payload.

## Vận hành

Compose mặc định khởi chạy thêm service `notifications`, dùng cùng image API và kết nối runtime không sở hữu bảng. Chỉ gọi hàm DB cố định `jkc_refresh_due_notifications()`, không public cổng hoặc cung cấp quyền ghi thông báo tùy ý. Service ghi heartbeat sau mỗi lần quét thành công, retry sau 30 giây khi lỗi, healthcheck phát hiện heartbeat quá 11 phút.

```sh
docker compose --project-name jkc-local --env-file deploy/.env -f deploy/compose.yml -f .local/compose.local.yml ps
docker compose --project-name jkc-local --env-file deploy/.env -f deploy/compose.yml logs --tail 20 notifications
```

Source local ngoài Compose cần chạy thêm `python -m app.notification_worker` bằng runtime connection sau migration/provision. Các API đọc không tự chạy scheduler. UTC được lưu trong DB; giao diện hiển thị giờ Việt Nam.

Backup trước migration ở môi trường có dữ liệu. Downgrade chỉ gỡ tính năng mới, giữ payload/read_at và giữ RLS đóng để tránh lộ hộp thư nếu runtime chưa được cấp lại quyền. Khi cần trở lại đầy đủ trạng thái trước nâng cấp, dùng bản backup; metadata định danh sự kiện không còn sau downgrade.

## Kiểm chứng

`starter/apps/api/tests/test_notifications.py` kiểm tra các quyết định duyệt, HR, thu hồi quyền, giao việc/rollback, nhắc trùng đồng thời, hoàn thành khóa học, phân trang, thay đổi bộ phận, CSRF, đăng nhập và quyền SQL của runtime. Luôn chạy trên DB `jkc_test*` riêng. Frontend phải qua lint, typecheck và production build trước cập nhật.

Kiểm chứng local ngày 01/12/2026: **112 backend tests PASS**, trong đó 9 ca cho thông báo; Python lint/format, frontend lint/typecheck/production build và OpenAPI validation PASS. Migration 009 đã được thử upgrade/downgrade 008/re-upgrade trên DB test riêng. Sau backup, đã áp dụng vào stack `jkc-local`: 6 service healthy, scheduler đã quét thành công; `/login` và readiness trả 200, hộp thư chưa đăng nhập trả 401, hộp thư employee trả 200 và có 3 thông báo giao việc từ dữ liệu demo hiện hữu. JUnit và backup nằm trong `.local/`, không đưa vào Git. Chưa xác minh trực quan lại giao diện bằng trình duyệt do kết nối công cụ trình duyệt của phiên làm việc bị chặn; không coi build là nghiệm thu UX desktop/mobile.

Giới hạn: chưa có SLA/deadline duyệt để nhắc người duyệt quá hạn; thông báo duyệt xuất hiện ngay khi gửi. Chưa có tùy chọn kênh nhận, digest hàng ngày hoặc escalation. Quyền mới được cấp sau khi yêu cầu duyệt đã tạo không tự sinh lại sự kiện; công việc vẫn có trong hàng đợi theo quyền hiện tại.
