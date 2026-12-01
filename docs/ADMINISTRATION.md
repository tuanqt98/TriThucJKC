# Quản trị người dùng, phòng ban và quyền

Đường dẫn `/admin/users`, chỉ hiển thị với TECH_ADMIN. API kiểm quyền và CSRF; mọi thao tác sửa được kiểm tra thêm trong các hàm PostgreSQL SECURITY DEFINER có search_path cố định, không cấp quyền UPDATE/DELETE thô lên bảng tổ chức hay vai trò cho runtime.

## Chức năng

- Danh sách tài khoản có tìm theo tên/tên đăng nhập/mã nhân viên, lọc bộ phận/trạng thái và phân trang server. Không trả password hash, reset token hoặc session hash.
- Tạo tài khoản nhân viên; mật khẩu ban đầu tối thiểu 12 ký tự, bắt buộc đổi ở lần đăng nhập đầu tiên. Mật khẩu không được lưu trong bộ nhớ trình duyệt lâu dài hoặc ghi vào audit.
- Sửa họ tên, mã nhân viên, bộ phận, trạng thái và các phòng ban được phân công làm trưởng bộ phận. Tên đăng nhập được giữ cố định.
- Chuyển bộ phận/đổi scope/khóa hoặc mở tài khoản thu hồi session và reset token cũ; dữ liệu đọc/học/nội dung và lịch sử không bị xóa.
- Thêm/sửa phòng ban, tổ chức cấp cha/con, ngừng/mở hoạt động. Chặn vòng lặp và chặn ngừng phòng ban còn nhân sự hoạt động, phạm vi quyền hoặc phòng ban con hoạt động.
- Cập nhật có revision, lý do và audit; thao tác bằng dữ liệu cũ trả 409. Khóa transaction ngăn race giữa thêm người vào phòng ban và ngừng phòng ban.
- Tab vai trò giải thích EMPLOYEE, DEPARTMENT_HEAD, HR, TECH_ADMIN và phạm vi thực tế.

## Ranh giới quyền

TECH_ADMIN chỉ cấp/thu hồi phạm vi DEPARTMENT_HEAD qua giao diện này, cùng quyền nhân viên mặc định. Tài khoản có HR hoặc TECH_ADMIN và tài khoản của chính người thao tác được bảo vệ khỏi sửa qua API quản trị. Quyền HR/TECH_ADMIN vẫn cần người phụ trách cấp quyền theo quy trình riêng; không tạo quyền HR cho tài khoản demo hiện tại. Reset mật khẩu vẫn qua operator CLI, không có API cấp mã reset cho TECH_ADMIN. Nội dung bí mật giữ ACL/RLS hiện có, không có quyền đọc toàn bộ nội dung được cấp thêm.

Không xóa người/phòng ban hoặc thay đổi điểm/ACK/lịch sử. Danh sách phòng ban và người dùng phục vụ quản trị nội bộ, không mở cho EMPLOYEE/DEPARTMENT_HEAD/HR chỉ dựa vào vai trò đó. Không tự tạo nhân sự thật hay cấp quyền thật khi triển khai tính năng.

## API và migration

| API | Mục đích |
|---|---|
| GET `/api/v1/admin/users` | Danh sách, bộ lọc, phân trang và thống kê tài khoản |
| POST `/api/v1/admin/users` | Tạo nhân viên (giữ `/api/v1/users` tương thích) |
| PUT `/api/v1/admin/users/{id}` | Cập nhật profile/trạng thái/phạm vi, kèm revision và reason |
| GET `/api/v1/admin/catalog` | Phòng ban, số nhân sự và danh mục vai trò |
| POST `/api/v1/admin/departments` | Thêm phòng ban |
| PUT `/api/v1/admin/departments/{id}` | Sửa phòng ban, kèm revision và reason |

Migration `010` bổ sung revision và các hàm quản trị. Backup DB trước khi áp dụng; chạy migration và `app.provision_runtime` bằng owner. API và worker tiếp tục dùng runtime không owner/BYPASSRLS. Downgrade 010 chỉ gỡ tính năng/revision, giữ tài khoản/phòng ban và audit đã tạo; khi trở lại source cũ cần provision lại runtime và đối chiếu head.

Kiểm thử: `tests/test_administration.py` sử dụng runtime thật trên DB `jkc_test*` riêng; `tests/administration.spec.ts` tạo/khóa tài khoản `uat_` tổng hợp và kiểm tra từ chối nhân viên trên desktop/mobile. Runner HTTPS hiện yêu cầu đủ 16 ca, không chấp nhận skip. Chưa thay thế UAT thực địa hoặc cho phép production.
