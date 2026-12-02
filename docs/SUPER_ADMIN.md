# Quản trị tối cao

Migration `016` bổ sung vai trò ứng dụng `SUPER_ADMIN`, cấp riêng theo yêu cầu chủ hệ thống. `TECH_ADMIN` vẫn giữ phạm vi cũ; không tự động chuyển mọi quản trị kỹ thuật thành quản trị tối cao. Không tự cấp quyền theo tên đăng nhập.

Quản trị tối cao xem nội dung trong mọi bộ phận và mức chia sẻ, kể cả bản nháp và tệp riêng tư; quản lý danh mục, nhân sự, bản nháp, phê duyệt, giao đọc/giao học, hồ sơ sự cố, học liệu, báo cáo và xuất Excel toàn hệ thống. `/learning/manage` liệt kê toàn bộ khóa học; `/learning` vẫn là nhiệm vụ học của chính tài khoản. Menu hiển thị các trang quản trị và nhãn **Quản trị tối cao**.

Quyền được kiểm ở API và PostgreSQL/RLS. Vai trò này không phải PostgreSQL superuser: tài khoản DB runtime vẫn không sở hữu bảng, không BYPASSRLS, không tự cấp vai trò. Không mở thêm quyền sửa lịch sử đã ban hành, ACK, điểm thi hoặc chứng nhận; tác giả vẫn không tự phê duyệt nội dung mình tạo.

## Cấp và thu hồi

Sao lưu DB/private files, triển khai migration `016` và provision runtime, rồi dùng kết nối owner từ service `migrate` để cấp cho đúng tài khoản được chỉ định:

```sh
docker compose --project-name YOUR_PROJECT --env-file YOUR_ENV -f deploy/compose.yml --profile ops run --rm --no-deps migrate python -m app.grant_super_admin --username admin --authorization-reference "Owner explicitly authorized highest application permissions"
```

Thêm `--revoke` để thu hồi. Mỗi thay đổi được ghi audit, cấp lặp không tạo quyền trùng. Các request đang đăng nhập đọc lại vai trò nên quyền mới/thu hồi có hiệu lực từ request tiếp theo; tải lại trang để cập nhật menu.

Không có HTTP endpoint cấp/thu hồi SUPER_ADMIN. Giao diện nhân sự bảo vệ tài khoản của chính mình và các tài khoản SUPER_ADMIN khác; thao tác vai trò tối cao đi qua owner CLI. Quản trị tối cao được quản lý hồ sơ/vai trò trưởng bộ phận của tài khoản HR/TECH_ADMIN, nhưng không cấp/xóa vai trò đặc quyền đó qua form.

Seed DEMO chuẩn vẫn tạo `admin` là TECH_ADMIN, không âm thầm cấp quyền rộng trong mọi môi trường. Việc nâng tài khoản `admin` trên máy local được thực hiện riêng bằng lệnh đã xác thực này. UAT tạo tài khoản SUPER_ADMIN tổng hợp riêng trong DB DEMO có guard, không nâng tài khoản sẵn có.

Rollback `016` bỏ quyền bypass và menu cần đi kèm image cũ. Bản ghi vai trò/cấp quyền và audit được giữ; role SUPER_ADMIN không có hiệu lực khi các helper `016` đã gỡ. Sau rollback phải provision runtime theo phiên bản tương ứng.
