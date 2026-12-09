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

## Nhập tài khoản từ Excel

Trong tab **Tài khoản**, chọn **Nhập từ Excel** → **Tải file Excel mẫu**. File có sheet `Tai khoan` với bốn cột cố định: **Tên đăng nhập**, **Mã nhân viên**, **Họ và tên**, **Mã phòng ban**. Sheet `Phong ban` liệt kê mã của các phòng ban đang hoạt động tại thời điểm tải. Điền dữ liệu từ dòng 2, giữ nguyên tên sheet/tiêu đề và dùng kiểu Văn bản (Text) cho mã để bảo toàn số 0 đầu. Cột nhập trong file mẫu được định dạng Text.

Chỉ nhận `.xlsx`, tối đa 1 MiB và 100 dòng dữ liệu. Không nhận `.xls`, macro, liên kết ngoài, công thức, cột quyền/mật khẩu hoặc ô số/ngày. Nội dung ZIP được giới hạn dung lượng giải nén; không giải nén ra ổ đĩa, không chạy Excel hoặc công thức. File gốc không được lưu trên máy chủ.

Chọn file → **Kiểm tra danh sách** để xem từng dòng và lỗi. Tên đăng nhập trùng không phân biệt hoa/thường; mã nhân viên trùng, phòng ban không hợp lệ/ngừng hoạt động và trường sai định dạng được báo theo dòng. Xem trước không tạo tài khoản. Khi còn lỗi, sửa file và chọn lại. **Xác nhận tạo** gửi lại chính file đã xem trước; backend kiểm dấu SHA-256 và kiểm tra dữ liệu lại trong transaction. Chỉ khi tất cả hợp lệ mới tạo toàn bộ, tránh danh sách dở dang khi lỗi/race. Tài khoản có sẵn không được sửa hoặc bỏ qua âm thầm.

Mỗi tài khoản mới có mật khẩu tạm ngẫu nhiên riêng, chỉ vai trò EMPLOYEE và bắt buộc đổi mật khẩu lần đầu. File kết quả `.xlsx` tự tải sau khi tạo thành công, có tên đăng nhập/mã/họ tên/phòng ban/mật khẩu tạm. Người quản trị chuyển riêng mật khẩu cho từng người. File kết quả trả `no-store`; mật khẩu thô không lưu trên server, không vào audit. Có thể tải lại từ bộ nhớ trang trước khi đóng/rời trang. Nếu mất kết nối ở bước tạo hoặc mất file kết quả, kiểm tra danh sách trước khi thử lại và dùng quy trình reset mật khẩu hiện hành khi cần; không khôi phục mật khẩu từ hash.

TECH_ADMIN hoặc SUPER_ADMIN được cấp riêng mới được tải mẫu/kiểm tra/nhập; hai POST yêu cầu session, Origin và CSRF. Không nhập HR, TECH_ADMIN, SUPER_ADMIN hoặc phạm vi trưởng bộ phận qua Excel. Dùng luồng quản trị/cấp quyền hiện hành cho phân công riêng. Mỗi tài khoản tạo thành công giữ audit `USER_CREATED`; nhập lỗi giữa chừng rollback cả tài khoản, vai trò và audit của batch. Không thay schema hoặc quyền SQL; dùng lại cơ chế tạo nhân viên và runtime hiện có.

API: `GET /api/v1/admin/users/import/template`, `POST /api/v1/admin/users/import/preview` (multipart `file`, trả JSON xem trước), `POST /api/v1/admin/users/import` (multipart `file` + `fingerprint`, trả 201/XLSX kết quả). Kiểm thử: `tests/test_user_import.py`, `tests/user-import.spec.ts`.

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
