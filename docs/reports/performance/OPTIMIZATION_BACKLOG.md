# Backlog cần PO duyệt — PERF-0

Tất cả trạng thái **PROPOSED, chưa triển khai**. Các ước lượng dưới đây là giả thuyết lập kế hoạch, không phải số đo after. Ngưỡng latency cần kiểm chứng trên runtime, không lấy owner làm kết quả dự kiến.

## B1-DASH — scoped aggregate dashboard (ưu tiên cao, rủi ro vừa)

- **Bằng chứng:** p95 738,901 ms ở 100 và 8.252,792 ms ở 1.000; profile 100:13 SQL, DB 673/735 ms. `listing()`4 lần tạo8 query core, trong đó3 page chỉ dùng total.
- **Nguyên nhân:** đọc body/page không dùng và quét/count phạm vi nhiều lần, cộng chi phí RLS.
- **Phương án:** tách aggregate theo kind trong cùng scope runtime/RLS, query featured riêng; giữ counts/approval/learning semantics.
- **Ước lượng lợi ích:** core8→2 SQL là giảm 75% số core query, không đồng nghĩa latency giảm 75%; p95 cần đo lại. Khoảng 2–3 ngày gồm regression.
- **Rủi ro:** total lệch ACL/status/archive, dashboard thừa/thiếu dữ liệu, featured sort thay đổi.
- **Rollback:** revert commit API, không migration, giữ contract cũ; không shared cache.
- **Nghiệm thu:** so JSON counts/IDs/featured order trên mọi actor và 4 scale; p95≤500 ms mục tiêu, lỗi 0; backend+OpenAPI+dashboard/notification UI regression.

## B1-PAGE — workspace/mine/queue pagination (cao, rủi ro vừa)

- **Bằng chứng:** `/workspace/contents` decoded 96.067→975.539 bytes khi 100→1.000, endpoint array không giới hạn; mine và approvals lọc phía client; edit draftId tải array.
- **Nguyên nhân:** API quản lý trả body của toàn tập được cấp quyền dù UI hiển thị một trang.
- **Phương án:** contract paginated mới, scoped filter/sort/count server; detail lookup theo ID cho draft edit; client chuyển theo contract, không âm thầm đổi kiểu response của consumer cũ.
- **Ước lượng lợi ích:** giới hạn10–20 items/request; payload không tăng tuyến tính với toàn bộ tập; chưa có tỷ lệ giảm wire đáng tin. Khoảng 3–5 ngày.
- **Rủi ro:** mất selection qua trang, sai review eligibility, stale revision, tác vụ hàng loạt ngoài scope.
- **Rollback:** revert API+client cùng PR/feature boundary, giữ endpoint legacy trong giai đoạn chuyển; không sửa workflow.
- **Nghiệm thu:** IDs/totals đúng theo actor/status, stable tie-break ID, filter/page reset, Back, keyboard/mobile, 409stale/self-review/CSRF; p95 list≤500 ms, decoded payload bounded.

## B1-SEARCH — giảm công việc search lặp (cao, rủi ro vừa)

- **Bằng chứng:** runtime search EXPLAIN 1.000=3.714,636 ms/113.205 shared hits; HTTP common p95=4.988,137 ms. Nhiều term trong legacy match tạo nhánh/subquery lặp; library/search có tập scope/facets cần bảo toàn.
- **Nguyên nhân:** kế hoạch nhiều công việc theo term và quyền; chưa tách chính xác chi phí từng helper nên không hứa chỉ sửa SQL đủ đạt SLO.
- **Phương án:** thử refactor query scoped/versioned thành expression/set dùng lại trên lab, giữ normalization và escape, không đổi policy trong B1.
- **Ước lượng lợi ích:** chưa định lượng; chỉ nhận nếu EXPLAIN và p95 tốt hơn, search≤800 ms mục tiêu. Khoảng 2–4 ngày thử nghiệm, có thể dừng nếu không cải thiện.
- **Rủi ro:** đổi AND/OR terms, accent/wildcard, draft leakage, facets/count ngoài scope, planner materialization làm chậm.
- **Rollback:** revert query commit; không cache/không migration.
- **Nghiệm thu:** query corpus tiếng Việt có/không dấu/NFD/literal%_ và zero-result; same ordered IDs/totals/facets trên 4 scale, mọi role; published-version only, search race/abort UI; backend+search UI.

## B1-DTO — card excerpt DTO (vừa, rủi ro vừa)

- **Bằng chứng:**12 cards vẫn nhận full `body`; library 1000≈22.525decoded bytes, workspace≈975.539; browser tự tính excerpt.
- **Nguyên nhân:** projection dùng chung detail/list; body fixture rất nén được nên wire có thể giảm ít hơn decoded.
- **Phương án:** card DTO explicit excerpt/thumbnail/status/task metadata; detail lấy body; không bỏ field âm thầm của legacy contract.
- **Ước lượng lợi ích:** ít parse/serialization/body bytes, chưa có after hoặc tỷ lệ;1–2 ngày sau B1-PAGE.
- **Rủi ro:** excerpt tiếng Việt/markdown sai, thiếu field card/link/quyền.
- **Rollback:** revert DTO+consumer cùng commit, giữ legacy shape.
- **Nghiệm thu:** schema/OpenAPI, UI snapshots/content equivalence, measured decoded+wire bytes/parse time; không cache private body.

## FE-IMAGE — responsive public illustrations (quick win, rủi ro thấp–vừa)

- **Bằng chứng:**879.700encoded bytes ảnh≈72% subresources knowledge first load; public DEMO originals `unoptimized`; mobile375 LCP lab p75=3.808 ms.
- **Nguyên nhân:** ảnh gốc lớn hơn kích thước card/recent; không có responsive delivery phù hợp.
- **Phương án:** sizes/srcset/derivatives cho public assets, đúng priority/lazy, width/height/alt giữ layout. Không đổi private auth downloads. PO duyệt tolerance trước lossy compression.
- **Ước lượng lợi ích:** mục tiêu thử giảm≥50% image transfer ở mobile với độ nét PO chấp nhận; đây là tiêu chí thử, không phải kết quả đã đạt;1–2 ngày.
- **Rủi ro:** blur ảnh, LCP priority sai, CLS, public cache nhầm private file.
- **Rollback:** revert asset references/image config, giữ original files; không xóa artifacts.
- **Nghiệm thu:**4 viewports/UI-01…09, visual/accessibility, no overflow/CLS≤0,1; 5+lượt cold cache cùng network, LCP mobile p75≤2,5 s mục tiêu; auth404/no-store private files.

## B2-INDEX — index ứng viên theo plan (vừa, rủi ro vừa)

- **Bằng chứng:** inventory đã có approved trgm/department/version/tag/equipment indexes; sort/process có trong query; owner/runtime gap lớn hơn owner execution.
- **Nguyên nhân:** index ứng viên có thể giảm sort/filter chọn lọc, nhưng không chứng minh xử lý hết RLS row cost.
- **Phương án:** lập ma trận filter/sort selectivity rồi thử index riêng trên clone; quyết định thứ tự cột/partial predicate theo actual plan; không thêm index job position khi chưa có model.
- **Ước lượng lợi ích:** chưa định lượng, không hứa phần trăm; chỉ ship index cải thiện plan+runtime p95 có đo,1–3 ngày thí nghiệm.
- **Rủi ro:** build locks, write overhead, disk size, migration transaction/concurrent-index compatibility.
- **Rollback:** migration remove đúng index mới, không drop index cũ; rehearsal trên DB test, backup/restore trước rollout nếu được duyệt.
- **Nghiệm thu:** EXPLAIN owner/runtime 4 scale, selective/common/zero/deep-page/sort; migration PG16/17 nếu còn hỗ trợ, data equivalence/ACL 0 diff, write cost/index size, restore drill.

## POOL — connection lifecycle (thấp, rủi ro bảo mật vừa)

- **Bằng chứng:** connection mới mỗi request;100profileconnect8–10 ms,1 connection/request.
- **Nguyên nhân:** connection setup cố định; không phải nguyên nhân chính của query nhiều giây.
- **Phương án:** pool có boundedmax, queue/recovery/reset, transaction-local identity; giữ function-scopeddependency commitbefore-response.
- **Ước lượng lợi ích:** khoảng8–10 ms/request trong lab quan sát trước queue cost; chưa có after/throughput win;1–2 ngày.
- **Rủi ro:** identity/cursor/session leak giữ auser, idle transaction, max_connections, stale/revoked rights.
- **Rollback:** về connectperrequest bằng revert; không fallbackowner.
- **Nghiệm thu:** alternating/concurrent actors cùng connection, rollback/error/cancel/revoke identity, commit boundary tests, pool exhaustion/reconnect, ACL files/quiz; C1/C4 load và DB connection count.

## B3-RLS — thiết kế lại cách kiểm tra quyền (cao, rủi ro cao, **duyệt riêng trước lập trình**)

- **Bằng chứng:** cùng SQL 1.000article page22,898owner/928,057runtime; search39,900/3.714,636; row-dependent policy/helper và warm buffer work. Raw plans ở 10 k/50 k ghi rõ timeout.
- **Nguyên nhân:** chi phí quyền chi phối trong các plan này; chưa đo chính xác số lần/helper cost, chưa có giải pháp được chứng minh.
- **Phương án:** trước tiên security design+threat model và profile helper trên isolated fixture; scoped set/statement reuse nếu chứng minh đúng; không disable RLS/BYPASS/API owner/new SECURITY DEFINER trốn quyền. Tránh recursion contents↔versions, search_path/injection, SUPER global-null semantics.
- **Ước lượng lợi ích:** chưa định lượng; owner là lower-cost counterfactual, không phải after projection. Thiết kế2–4 ngày; implementation estimate chỉ sau PO review.
- **Rủi ro:** cross-department/restricted/draft/file/quiz leakage, revoke không hiệu lực, recursion, security definer privilege escalation.
- **Rollback:** revert migration/policies đã review và rehearse, restore nếu cần; API vẫn runtime, maintenance window do PO duyệt.
- **Nghiệm thu:** old/new cùng snapshot, **0 diff ordered IDs/totals/facets/role/file permissions**, all statuses/archives/new draft/published version/HR/admin/SUPER global+scoped+revoked/no identity, concurrent transactions;143+backend/quiz DATA39/39B/G2/AV/UI-01–09; p95 SLO cả4 scale; DB restore drill.

## INFRA / FE-TRACE — observability và capacity (vừa)

- **Bằng chứng:** Docker 4 vCPU/5,79 GiB; build cache31,99 GB; C free≈11,8 GiB; json-file chưa max-size; mobile375 LCP fail; chưa có RUM/React commit trace/production load.
- **Nguyên nhân:** thiếu guardrails và mẫu thực tế; chưa chứng minh disk cache/React rerender gây độ trễ DB.
- **Phương án:** đo log bytes/peak resources/build times định kỳ, rotation/quota với retention được duyệt; privacy-safe RUM và React Profiler trên lab; lập capacity test sau B1/B3. Không prune volume/artifact hoặc xóa log tự động trong audit.
- **Ước lượng lợi ích:** giảm rủi ro đầy đĩa và tăng khả năng quy nguyên nhân; không hứa latency gain;1–2 ngày instrumentation+chu kỳ RUM thực tế.
- **Rủi ro:** mất log khi retention quá ngắn, PII/query leak vào analytics, profiler làm lệch số đo.
- **Rollback:** revert config/instrumentation, giữ log/archive theo PO; không xóa volume.
- **Nghiệm thu:** secret scan/analytics privacy, retention recovery, before / after resource capture, no restart/OOM under agreed load, signed-off real device/CWV sample window.
