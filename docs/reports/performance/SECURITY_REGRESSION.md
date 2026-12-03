# Bảo mật và regression — PERF-0

**Chưa thay ứng dụng/DB policy/index; không có test after-optimization.** Audit branch chỉ thêm hồ sơ đo. CI baseline thành công không thay thế việc chạy lại bộ test bắt buộc sau mỗi PR tối ưu.

## Bằng chứng baseline

[CI 46870555904](https://github.com/tuanqt98/TriThucJKC/actions/runs/46870555904), HEAD `a7ae769eea29a5b87cfde720110103552f72afd5`:

| Kiểm tra | Bằng chứng / phạm vi |
|---|---|
| Backend PG17 | Downloaded JUnit:143 tests,0 failure,0error,0skipped,109,70 s |
| Backend PG16 | CI log:143passed,102,43 s |
| Static/toolchain | Foundation job xanh: Ruff, OpenAPI, TypeScript, ESLint và web build theo workflow |
| Browser foundation | CI log14passed |
| Browser HTTPS staging | CI log30passed, real scanner; không gọi đây là mới chạy trên audit50 k |
| Backup/restore baseline | CI xác nhận exact data, attachments, reading và quiz history giữ nguyên trên isolated restored volumes |

JUnit có test demo guard/G2, runtime unscoped/answer-key isolation, file ACL/scanner fail-closed, concurrent/stale quiz sau pass, approval/self-review/HR, SUPER_ADMIN global/revocation và commit-before-response. Kiểm tra cụ thể bằng tên testcase ở artifact, không suy ra full load-security matrix từ một dấu CI xanh. JS model unit test coverage theo workflow; không gộp số backend/browser thành một số “tất cả test”.

## Audit runtime và ACL mới đo

- Runtime không superuser/BYPASSRLS/createdb/createrole. Không user context đọc0 contents. API sử dụng runtime DSN trong isolated cluster; owner chỉ seed/EXPLAIN đối chứng và reference explicit ACL.
- Security matrix100 và 1 k:4 actor employee/head/other/admin; cùng snapshot, reference owner+explicit published ACL so với runtime. Kiểm tập IDs, total API/library, page IDs thuộc tập được phép, draft-only marker total0. Raw từng actor tại `security-100.json`, `security-1000.json`.
- Đây là **baseline cùng policy**, không phải B3 old/new equivalence. Không kết luận mọi policy đều tương đương chỉ từ những actor này.
- Upload1 JPEG DEMO qua scanner thật/normalizer và API thường; owner download200, other404, no-store; submit/approve200. Không chèn CLEAN thủ công, không tắt ClamAV, không cấp quyền ngầm.
- Các lần thử security ở 10 k/50 k nếu timeout được ghi `security-attempt-*.json` là **INCOMPLETE**, không pass. Cần hoàn tất all-role/facet/file matrix sau khi có query chạy trong budget.

## Khoảng chưa được chứng minh

Audit scale fixture chỉ 4 actor; HR/SUPER_ADMIN có coverage CI nhưng chưa có ma trận scale mới cho HR/SUPER global/scoped/revoked. Chưa đối chiếu facet đầy đủ ở mọi filter/term/role, chưa stress quiz/media/reading assignment hàng nghìn dòng, chưa có multi-user200 concurrency. Không có 0 diffafter vì chưa có patch. Tệp attachment1 mẫu không đủ kết luận antivirus throughput hoặc PDF/video p95.

Raw browser incident404 ở DEMO guide cũ là optional-source fallback được component xử lý; giữ nguyên record, không nhầm với lộ quyền hoặc lỗi mới. HTTP timeout/500 ở scale lớn là reliability/performance failure thực sự của lab, không được gọi là security pass.

## Bộ nghiệm thu sau mỗi thay đổi

Backend pytest, frontend unit, TypeScript/ESLint/Ruff/OpenAPI; Playwright UI-01–09 ở 4 viewport; ACL/RBAC/RLS all-role; quiz DATA39/39B, G2/G2-R1, real ClamAV/upload / download, approval workflow vàoptimistic revision. Nếu ảnh hưởng DB: migration và isolated backup/restore với checksum/data/history.

Oracle trước/sau phải cùng snapshot: ordered IDs/totals/facets, current published version, archive/status, restricted/company/department/ACL grant, file parent/version permissions, revoked session/role, null identity. Yêu cầu0 permission errors và 0 business diff. B3 cần review policy/SECURITY DEFINER/search_path/recursive policy riêng, PO duyệt **trước viết code**. Pool cần hai actor luânphiên cùng connection và commit/rollback/cancel không để identity tồn dư.

Không sửa production, không export dữ liệu nội bộ, không công khai.env/DSN/cookies/token. Evidence public chỉ số liệu fixture DEMO và cấu hình/schema vốn có trong repo; log/cache gốc và credentials riêng giữ ngoài git.
