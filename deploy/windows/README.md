# Tri Thức JKC trên Windows Server

Quy trình cài **staging nội bộ** trên Windows x64 theo mô hình build ZIP, xác thực SHA-256, chép sang máy chủ rồi kích hoạt bằng WinSW. GitHub Actions chỉ build và kiểm thử gói. Thư mục mẫu là `C:\TriThucJKC`.

## 1. Kiểm tra chung máy với CustomerOps

Chạy `check-host.ps1` trên Windows Server để lấy danh sách cổng đang lắng nghe. Các số dưới đây là **đề xuất để IT kiểm tra và cấp**, chưa phải cấu hình đã áp dụng.

| Thành phần JKC | Cổng mẫu | Phạm vi |
|---|---:|---|
| Caddy JKC | 18443 | Loopback khi cài thử. Sau khi IT cấp DNS và firewall, bind địa chỉ mạng nội bộ đã duyệt |
| FastAPI | 18100 | Loopback |
| Next.js | 18101 | Loopback |
| PostgreSQL 16/17 dành riêng cho JKC | 15432 | Loopback |
| ClamAV | 13310 | Loopback hoặc scanner nội bộ riêng được quản trị |

Giữ các dịch vụ hiện có của CustomerOps. JKC cần Windows x64, Node.js 22 x64, Python 3.12 x64 và PowerShell 7.2 trở lên. Dành riêng PostgreSQL, ClamAV và Caddy cho JKC hoặc dùng đầu cuối đã được IT cấp riêng. Cấu hình ClamAV cập nhật chữ ký và cho phép quét stream tối thiểu 50 MiB.

## 2. Tạo gói

Chạy trên máy Windows x64 có quyền tải dependency từ kho đã được duyệt. `-ApiPort` phải khớp cổng đã chọn trên máy chủ.

```powershell
pwsh -File deploy/windows/build-release.ps1 -Revision HEAD -ApiPort 18100
```

Đầu ra nằm trong `.local/windows` và gồm ZIP cùng tệp `.sha256`. Script lấy mã nguồn từ commit, build Next.js standalone và tải wheel Windows từ lockfile. Gói chỉ có chương trình, dependency, migration và cấu hình mẫu. PostgreSQL, ClamAV, Caddy, Node, Python và WinSW được IT cài riêng.

Workflow **JKC Windows staging package** build cấu hình cổng mẫu trên Windows runner, giải nén và cài wheel offline, kiểm tra import API và mở trang đăng nhập. Tải artifact `jkc-windows-x64` trong run tương ứng. Trên Windows Server 2019 của công ty vẫn cần smoke test qua HTTPS và PostgreSQL staging.

## 3. Cài hạ tầng một lần

1. Tạo cây thư mục riêng gồm `ops`, `config`, `uploads`, `logs`, `releases`, `backups`, `proxy-data` và `proxy-config`. Chép `start-app.ps1` vào `ops` từ bản đã duyệt. Giữ cấu hình thật bên ngoài thư mục release.
2. Trên **instance PostgreSQL riêng của JKC**, dùng DBA tạo role `jkc_owner` và database rỗng `jkc_staging` do role này sở hữu. Đặt `ALTER DATABASE jkc_staging SET jkc.environment = 'staging';`. Bước migration dùng role đủ quyền tạo và cấp quyền cho `jkc_runtime` trên instance riêng. Tài khoản API và worker dùng role runtime. Tạo mật khẩu riêng trên máy chủ, điền các bản sao `runtime.env` và `migration.env` trong `config`; giới hạn quyền đọc file migration cho người triển khai. Không dùng URL hoặc role của CustomerOps.
3. Sao chép `server.json.example` thành `config/server.json`. Chọn đúng các cổng, đường dẫn Node và `pg_dump`, cùng URL HTTPS nội bộ. Sao chép `Caddyfile.example` thành `config/Caddyfile`. Dùng cùng hostname/cổng trong Caddy, `server.json` và `runtime.env`.
4. Đăng ký ba dịch vụ WinSW `TriThucJKC-Api`, `TriThucJKC-Web`, `TriThucJKC-Worker` từ `service-app.xml.example`. Đăng ký proxy riêng `TriThucJKC-Proxy` từ `service-proxy.xml.example`. Mỗi dịch vụ có cặp EXE/XML cùng tên. IT chọn tài khoản dịch vụ quyền tối thiểu trước khi chạy. Tài khoản app có quyền đọc release và chỉ API có quyền sửa kho tệp riêng. Worker cần quyền đọc `runtime.env`, web và proxy không cần file này. Các tài khoản dịch vụ có quyền ghi vào thư mục log riêng. [Cài dịch vụ WinSW](https://winsw.github.io/v2/doc/installation/)
5. Kiểm tra cấu hình Caddy và chỉ chạy proxy JKC sau khi kiểm tra cổng. CA và dữ liệu TLS của proxy lưu trong các thư mục riêng của JKC. IT cài **chứng chỉ CA công khai** trên máy thực hiện health check và thiết bị thử nghiệm. [Thư mục dữ liệu Caddy](https://caddyserver.com/docs/conventions#data-directory)

## 4. Kiểm tra gói và kích hoạt

Chép ZIP và checksum vào thư mục riêng của JKC. Lấy giá trị SHA-256 từ nguồn build đã tin cậy. Sau khi giải nén bộ script đã kiểm tra checksum, dùng các lệnh sau với đường dẫn và tên gói thực tế.

```powershell
pwsh -File .\prepare-release.ps1 -Zip C:\TriThucJKC\incoming\trithuc-jkc-YYYYMMDD-HHMMSS-COMMIT.zip -Sha256 <SHA256> -Root C:\TriThucJKC
pwsh -File .\deploy-release.ps1 -Root C:\TriThucJKC -Release trithuc-jkc-YYYYMMDD-HHMMSS-COMMIT -Migrate
```

Lần cài đầu trên DB thử rỗng cần `-Migrate` để lên schema 016. Commit giao diện `e0fc5ef` không đổi schema. Các lần nâng cấp chỉ có giao diện bỏ `-Migrate`; script sẽ báo nếu phát hiện chênh lệch schema. Cấu hình native trong bộ cài Windows là phần mới so với Docker DEMO.

Script chỉ dừng API, web và worker của JKC. Script sao lưu database và tệp riêng khi các dịch vụ ghi đã dừng, tạo checksum và dấu `COMPLETE`, đổi bản đang chạy rồi kiểm tra API localhost, API qua HTTPS và trang đăng nhập. Nếu lỗi cùng schema, script khôi phục bản trước và khởi động lại các dịch vụ vốn đang chạy. Nếu đã thử migration và gặp lỗi, dịch vụ để dừng cho IT kiểm tra bản sao lưu và schema trước khi khôi phục. Script không hạ schema tự động.

Sau lần đầu, kiểm tra đăng nhập DEMO bằng dữ liệu thử được IT phê duyệt, tải một học liệu thử để kiểm tra ACL và ClamAV, xem log worker, thử khôi phục backup vào DB/khối lưu trữ riêng. Chỉ chuyển WinSW sang tự khởi động sau khi đạt kiểm tra. Giữ các release cần cho rollback. Lập lịch sao lưu riêng và xác nhận bản sao ngoài máy trước khi mời nhân viên sử dụng. [Runbook staging về sao lưu và khôi phục](../../docs/STAGING_RUNBOOK.md)
