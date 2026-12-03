# DATA20-B1a — Dashboard scoped aggregate

Gói đầu đã được PO cho phép sau PERF-0. PR này độc lập với FE-IMAGE; không thay RLS, SECURITY DEFINER, index, quyền, migration, cache hoặc API contract.

## Thay đổi và tính tương đương

Dashboard trước đây gọi `listing()` bốn lần: ba lần chỉ để lấy total theo loại, một lần lấy ba bài nổi bật. Mỗi lần đều chạy page và count, tổng8query chính. Bản mới dùng một aggregate với3filtered counts và một query lấy đúng3featured items, tổng2query chính.

Giữ nguyên `BASE` gồm archived/status/current-published-version và `READ_ACL`, runtime DSN, scope SUPER_ADMIN tường minh và thứ tự featured `v.created_at DESC,c.id`. Những phần learning/processes/pending approvals không đổi. Không dùng owner để chạy API và không shared-cache kết quả theo quyền. Đây là giảm số lượt truy vấn, không phải thay policyB3.

## Kiểm thử

Thêm regression so Dashboard với các API danh sách đang có, gồm tổng từng loại, featured payload/order, learning, approvals và processes. Fixture có4visibility,2department,3kind, phiên bản đã ban hành kèm draft mới hơn, draft-only/pending-only/archived. Runtime actors gồm employee/head/other/admin, HR global/scoped và SUPER_ADMIN global/scoped; kiểm lại sau thu hồi quyền trong cùng session.

Các bước bắt buộc: backend pytest PG16/17, frontend model tests, TypeScript/ESLint/Ruff/OpenAPI, Playwright UI01–09 ở4viewport qua workflow CI; real ClamAV và restore drill vẫn giữ. Đo before/after paired ASGI trên cùng DB fixture và đo HTTP qua Caddy ở100/1k/10k/50k. Legacy handler chỉ được dựng trong harness kiểm toán, không thêm endpoint vào ứng dụng được build/deploy.

Số đo và CI được ghi ở phần kết quả bên dưới. Không suy ra giảm75% số corequery là giảm75% latency; mục tiêu Dashboard p95≤500ms cần kiểm chứng. Nếu scale lớn timeout thì ghi censored/error, không tăng timeout để pass.

## Rollback

Revert commit API; không có migration hoặc dữ liệu cần chuyển đổi ngược. Giữ API/runtime/RLS cũ. Không merge hoặc deploy production trong gói thực hiện này. B3 vẫn cần PO duyệt riêng trước khi lập trình.

## Kết quả nghiệm thu — 03/12/2026

Code commit `0e52ed2`; [CI47034995845](https://github.com/tuanqt98/TriThucJKC/actions/runs/47034995845) xanh cả foundation, PostgreSQL17 và HTTPS staging acceptance. Backend có151tests trên mỗi PG16/17, gồm8case mới; frontend/static checks,30browser tests, real antivirus và restore drill đạt. Lượt pytest local trên DB regression riêng cũng151passed,311,42s; chỉ có2deprecation warnings đã tồn tại và cảnh báo cache không ghi được do mount read-only. Ruff/OpenAPI pass. ImageAPI và35Pythonfiles đối chiếu normalized SHA-256 trùng hoàn toàn với source.

### Đối chứng trên cùng dữ liệu

| Contents | n mỗi nhánh | Legacy p95 ASGI ms | B1 p95 ASGI ms | Giảm | SQL/request | Payload diff |
|---:|---:|---:|---:|---:|---|---:|
| 100 | 30 | 852.61 | 289.26 | 66.1% | 13 → 7 | 0 |
| 1000 | 10 | 6671.82 | 1990.02 | 70.2% | 13 → 7 | 0 |


ASGI TestClient trong process kiểm toán, runtime role, instrument cursor. Handler legacy chỉ có trong harness, giữ đúng4lần gọi listing cũ; không được thêm vào image/API được triển khai. Chạy xen kẽ thứ tự trước/sau theo lượt, warmup loại khỏi percentile. So payload JSON đầy đủ giữa hai nhánh, không chỉ count;0khác biệt ở100 và1k. 30mẫu/nhánh ở100,10mẫu/nhánh ở1k. Mẫu nhỏ, p99 không chứng nhận tail production. Thời gian ASGI không có transportHTTP; không lấy hiệu giữa hai lượt ASGI/HTTP để suy ra overhead mạng.

### HTTP qua Caddy sau sửa

| Contents | C1 n / errors | HTTP p50 ms | p95 ms | p99 ms | C4 n / errors | C4 p95 ms | C4 successful req/s |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 100 | 30 / 0 | 221.89 | 231.84 | 246.30 | 20 / 0 | 340.18 | 12.79 |
| 1000 | 30 / 0 | 1956.15 | 2113.49 | 2241.08 | 20 / 0 | 2911.62 | 1.48 |
| 10000 | 1 / 1 | N/A | N/A | N/A | Không chạy | N/A | N/A |
| 50000 | 1 / 1 | N/A | N/A | N/A | Không chạy | N/A | N/A |


C1 có1warmup rồi30mẫu ở100/1k; C4 có20request, gồm chi phí client mới mỗi request như protocol PERF-0. Throughput successful bằng attempted ở các lượt này vì không có lỗi. 10k/50k dừng ngay ở warmupHTTP503 do SQLstatement timeout10s, giữ1failure observation; không có p95 thành công, không chạy tiếp C4. Clientbudget15s; không tăng timeout để pass. Không gọi business_differences=0 ở các probe lớn là equivalence pass vì không có response thành công để đối chiếu.

Dashboard100 đạt mục tiêu500ms ở C1 và C4. **1k vẫn không đạt500ms;10k/50k vẫn chưa đáp ứng.** Đây là quick win có đo, không phải giải quyết hoàn toàn nút thắt RLS. Không suy ra năng lực200người từ C4.

### Plans của hai query mới

| Contents | Query | Owner Execution Time ms | Runtime Execution Time ms |
|---:|---|---:|---:|
| 100 | counts | 9.60 | 106.73 |
| 100 | featured | 4.88 | 73.14 |
| 1000 | counts | 80.50 | 1112.29 |
| 1000 | featured | 24.14 | 782.75 |
| 10000 | counts | 884.98 | TIMEOUT 57014 |
| 10000 | featured | 279.76 | 8975.45 |
| 50000 | counts | 4533.50 | TIMEOUT 57014 |
| 50000 | featured | 1613.75 | TIMEOUT 57014 |


Owner chỉ làm SQL reference; API và ASGI dùng runtime. Không disable RLS/BYPASSRLS, không đổi hàm/policy/index hay chạy APIowner. Raw EXPLAIN ANALYZE BUFFERS, HTTP samples, paired samples, seed counts, image/source hashes và JUnit tại [manifest](evidence/dashboard-b1/manifest.json). File raw có error/censoring, không có số after giả.

Fixture dùng DB mới `jkc_test_perf1`, cùng cluster lab riêng, giữ nguyên DB PERF-0. Append100→1k→10k→50k, nhiều kind/status/scope/version và1file JPEG qua ClamAV thật; control đã được submit/approve theo API. Text lặp dễ nén, chưa đại diện media nặng. Không chạy browser/pytest/build đồng thời với timedAPI. Docker4vCPU/~5,79GiB vẫn dùng chung host localstack, nên đây là số đo lab. CI là bằng chứng regression, không thay thế nghiệm thu thực địa.

Regression UI01–09 ở4viewport trên image FE+B1 đã hoàn tất qua HTTPS, xem kết quả kết hợp bên dưới. Không merge/deploy production. Thay policy B3 và rollout vẫn cần phê duyệt riêng.


## Kiểm tra kết hợp hoàn tất — 03/12/2026

Bản FE2 + API B1 qua HTTPS local đạt **168/168 browser tests, 0 fail, 0 skip**, gồm 10 suite trên 1440×900, 768×1024, 390×844 và 375×812: login12, Dashboard16, thư viện tài liệu16, chi tiết tài liệu16, Kho tri thức20, chi tiết bài16, chi tiết sự cố16, tạo bài24, khóa học16, phê duyệt16. Đây là functional regression, không phải phép đo tải đồng thời hoặc chứng nhận thiết bị thật. [Kết quả từng suite](evidence/dashboard-b1/ui-final-summary.json), [kiểm tra TLS](evidence/dashboard-b1/ui-tls-verification.json). Timeout suite giữ nguyên, không retry để che lỗi.

Các lần chạy trung gian thất bại được giữ dưới dạng summary: cookie Secure cần HTTPS, breakpoint tablet, placeholder thông báo, mock library contract và nhãn lịch sử/hồ sơ nguồn/tái diễn cũ. Suite Kho tri thức tạo đủ dữ liệu để thực thi phân trang thay vì skip; thẻ/thiết bị kiểm tra label exact để tránh trùng aria parent. Hồ sơ sự cố dùng fixture DEMO legacy riêng trên DB mới, 3 JPEG + 1 PDF qua scanner thật; thử nháp/ngoài bộ phận/admin kỹ thuật/không đăng nhập vẫn bị chặn. Không biến hồ sơ legacy chưa liên kết thành giải pháp được xác minh.

Chín suite dùng DB UI riêng; suite sự cố dùng DB incident riêng sau khi chín suite hoàn tất. Hai DB benchmark PERF-0/PERF-1 giữ nguyên; không dùng benchmark database cho các thao tác sửa/duyệt của UI. Các trial summary không chứng minh tính năng lỗi ở production: đó là kết quả ở lab trước khi chuẩn hóa transport, fixture và assertion theo contract hiện hành. Không công bố raw Playwright steps có thể chứa thông tin đăng nhập.
