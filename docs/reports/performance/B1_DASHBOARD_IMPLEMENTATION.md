# DATA20-B1a — Dashboard scoped aggregate

Gói đầu đã được PO cho phép sau PERF-0. PR này độc lập với FE-IMAGE; không thay RLS, SECURITY DEFINER, index, quyền, migration, cache hoặc API contract.

## Thay đổi và tính tương đương

Dashboard trước đây gọi `listing()` bốn lần: ba lần chỉ để lấy total theo loại, một lần lấy ba bài nổi bật. Mỗi lần đều chạy page và count, tổng8query chính. Bản mới dùng một aggregate với3filtered counts và một query lấy đúng3featured items, tổng2query chính.

Giữ nguyên `BASE` gồm archived/status/current-published-version và `READ_ACL`, runtime DSN, scope SUPER_ADMIN tường minh và thứ tự featured `v.created_at DESC,c.id`. Những phần learning/processes/pending approvals không đổi. Không dùng owner để chạy API và không shared-cache kết quả theo quyền. Đây là giảm số lượt truy vấn, không phải thay policyB3.

## Kiểm thử

Thêm regression so Dashboard với các API danh sách đang có, gồm tổng từng loại, featured payload/order, learning, approvals và processes. Fixture có4visibility,2department,3kind, phiên bản đã ban hành kèm draft mới hơn, draft-only/pending-only/archived. Runtime actors gồm employee/head/other/admin, HR global/scoped và SUPER_ADMIN global/scoped; kiểm lại sau thu hồi quyền trong cùng session.

Các bước bắt buộc: backend pytest PG16/17, frontend model tests, TypeScript/ESLint/Ruff/OpenAPI, Playwright UI01–09 ở4viewport qua workflow CI; real ClamAV và restore drill vẫn giữ. Đo before/after paired ASGI trên cùng DB fixture và đo HTTP qua Caddy ở100/1k/10k/50k. Legacy handler chỉ được dựng trong harness kiểm toán, không thêm endpoint vào ứng dụng được build/deploy.

Số đo và CI cuối sẽ bổ sung sau khi hoàn tất. Không suy ra giảm75% số corequery là giảm75% latency; mục tiêu Dashboard p95≤500ms cần kiểm chứng. Nếu scale lớn timeout thì ghi censored/error, không tăng timeout để pass.

## Rollback

Revert commit API; không có migration hoặc dữ liệu cần chuyển đổi ngược. Giữ API/runtime/RLS cũ. Không merge hoặc deploy production trong gói thực hiện này. B3 vẫn cần PO duyệt riêng trước khi lập trình.
