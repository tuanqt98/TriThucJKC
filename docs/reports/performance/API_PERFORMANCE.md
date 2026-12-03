# API và FastAPI — PERF-0

Các số đo HTTP p50/p95/p99, payload và lỗi ở [benchmark](BENCHMARK_BEFORE_AFTER.md), raw `evidence/http-*.json`. Client chạy cùng Docker network qua Caddy, database/runtime riêng; không phải latency mạng xưởng. Không thay API contract.

## Ánh xạ UI → API thực tế

| Màn hình | API baseline | Nhận xét |
|---|---|---|
| Dashboard `/` | `/api/v1/dashboard` | Gọi `listing()` 4 lần, mỗi lần page+count; employee profile tổng 13 SQL |
| `/knowledge`, `/documents` | `/api/v1/library` | Server page/filter/sort; MATERIALIZED scoped base dùng cho items/counts/facets |
| `/knowledge/mine` | `/api/v1/workspace/contents` | API trả array đầy đủ có body; UI lọc/phân trang sau tải |
| `/approvals` | `/workspace/contents`, `/workspace/people`, `/processes`, `/approvals` | Queue lấy nhiều dữ liệu có body, không chỉ trang review cần xem |
| Article/incidents/document list cũ | `/articles`, `/incidents`, `/documents` | Có server page+count; vẫn dùng legacy listing/search SQL |
| `/knowledge/new` | Metadata; chỉ khi có draft ID mới tải `/workspace/contents` | Không quy kết trang tạo trống tải mọi bài; edit một draft vẫn có thể tải toàn array |
| `/learning` | `/my/learning` | Fixture 2 course; chưa có stress hàng nghìn assignment/quiz |
| Detail | `/articles/{id}`, `/documents/{id}`, `/incidents/{id}` | Scoped lookup; các ID seed detail nhỏ không đại diện bài nhiều media |

## Query, payload và Python

Profile ASGI có instrument cursor tại 100 nội dung (một request/endpoint; **không phải p95**):

| Endpoint | Tổng ms | DB execute ms | Connect ms | SQL |
|---|---:|---:|---:|---:|
| Dashboard | 734,91 | 673,03 | 8,90 | 13 |
| Library | 264,95 | 243,45 | 8,42 | 4 |
| Articles | 216,14 | 200,42 | 8,58 | 5 |
| Workspace | 107,20 | 85,45 | 9,64 | 4 |
| Learning | 35,72 | 20,70 | 9,32 | 4 |

Dashboard dành khoảng 91,6% thời gian cho DB execute trong mẫu này. `listing()` trả page body ngay cả khi dashboard chỉ lấy total: 3 cặp page/count có thể thay bằng aggregate scoped. Đây là số query cố định lặp lại, không gọi nhầm là N+1 tăng theo số card. Chưa chứng minh có ORM N+1 khác.

Profile không tách chính xác validation/serialization/scheduling thành các timer riêng; phần còn lại tổng trừ DB/connect **không đồng nghĩa toàn bộ là serialization**. HTTP và ASGI profile là hai lượt đo khác nhau, không trừ trực tiếp để suy ra transport chính xác.

`SELECT` dùng chung mang toàn `v.body`; library đã giới hạn body theo page IDs, nhưng card vẫn nhận body để tạo excerpt. Workspace payload decoded tăng từ 96.067 lên 975.539 bytes khi scale 100→1.000. Vì body fixture lặp và Caddy nén, giảm decoded JSON không đồng nghĩa giảm wire cùng tỷ lệ. B1 đề xuất DTO excerpt và server paging, giữ contract versioned cho consumer cũ.

`db.py` mở một psycopg connection mỗi request, không có pool. Lợi ích trần quan sát được cho connect là khoảng 8–10 ms ở lab100, không đủ giải quyết dashboard nhiều giây. Nếu bổ sung pool phải giữ transaction-local `jkc.user_id`, commit/rollback trước response.start và reset giữ a hai user. Không đổi API sang owner.

Endpoint DB đồng bộ dùng `def`, được FastAPI chạy trong threadpool. Chưa có bằng chứng cần chuyển hàng loạt sang async; psycopg đồng bộ đặt trong async route mới có nguy cơ block event loop. Worker/process/pool tăng đồng thời cần đo DB connection và contention trước.

## Search, hủy request và cache

`knowledge-library.tsx` đã debounce, AbortController và request sequence guard. API đã chuẩn hóa tiếng Việt và escape wildcard. Không đề xuất thêm debounce trùng lặp. Browser abort không bảo đảm PostgreSQL đang chạy được hủy; phải test việc giữ connection/transaction khi rời trang. Search equivalence phải gồm dấu/không dấu, Unicode NFD, `%`, `_`, nhiều term, zero results, count/facet ngoài phạm vi, version mới chưa duyệt.

Giữ `no-store` cho session, nội dung theo quyền, approval, learning/quiz/điểm và private attachments. Chưa có bằng chứng cần shared content cache. Chỉ public static assets dùng cache theo content hash. Nếu sau này cache metadata/content riêng user phải có identity+scope+permission-version+published-version trong key, invalidation khi thu hồi quyền/ban hành/ẩn bài và test cross-user; không đưa vào quick win hiện tại.

## Upload/download và lỗi

Một JPEG DEMO đi qua ClamAV thật và normalizer: upload 201 mất 522,679 ms, download 200 mất 33,831 ms, 58.483 input bytes → 33.064 output bytes; actor ngoài phạm vi nhận 404/no-store. Submit/approve thực hiện bằng workflow thường. Chưa có p95 upload hoặc load PDF/video lớn; không bỏ scanner/fsync để tăng tốc.

Audit API áp statement cap 10 s và client 15 s trên stack lab để bảo vệ máy; giữ nguyên timeout production/source. Khi có timeout/500, raw giữ status/error, không tự retry để che lỗi. Sau request lỗi ở scale lớn, harness chờ runtime query idle trước case kế tiếp. Xem backlog **B1-DASH, B1-PAGE, B1-SEARCH, B1-DTO, POOL**.

Tham chiếu: [FastAPI sync/async](https://fastapi.tiangolo.com/async/), [Psycopg pooling](https://www.psycopg.org/psycopg3/docs/advanced/pool.html), [transaction lifecycle](https://www.psycopg.org/psycopg3/docs/basic/transactions.html).
