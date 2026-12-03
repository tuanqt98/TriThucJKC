# Kế hoạch PR và Gate PERF-0

**Chưa có quyền bắt đầu tối ưu ứng dụng.** Tài liệu master yêu cầu dừng Gate PERF-0 và chờ PO. Audit branch `audit/perf-0` lấy từ `ui/workspace-redesign@a7ae769`; không thay main, không merge hoặc deploy. PR#20 vẫn độc lập và đang mở.

## Thứ tự đề nghị sau duyệt

| PR nhỏ | Phạm vi | Phụ thuộc / điểm duyệt |
|---|---|---|
| PERF-FE1 | FE-IMAGE, chỉ public responsive images | PO duyệt asset/visual tolerance; không đụng ACL/cache private |
| DATA20-B1a | B1-DASH aggregate | Duyệt API equivalence; đo trước/sau cùng dataset |
| DATA20-B1b | B1-PAGE rồi DTO nếu hợp lý | Chốt contract/API+client migration; giữ workflow/revision |
| DATA20-B1c | B1-SEARCH | Corpus search+facets oracle, có thể không ship nếu không win |
| DATA20-B2 | Index thật sự có lợi | Đo ứng viên trước, review migration/lock/rollback; tách B1/B3 |
| PERF-POOL | Pool nếu connect cost/capacity vẫn đáng làm | Identity reset/commit boundary security review riêng |
| DATA20-B3-design | Thiết kế và threat model RLS | **PO phê duyệt riêng trước lập trình B3** |
| DATA20-B3-impl | RLS đã được duyệt | Old/new equivalence đầy đủ và restore; không gộp vào B1/B2 |
| PERF-OPS | Log/capacity/RUM | PO retention/privacy, không auto prune |

B3 có ưu tiên nghiên cứu cao vì owner/runtime gap, nhưng không triển khai lén trong một PR “query cleanup”. Các khoảng ngày công tại backlog là estimate kỹ thuật, chưa có lịch/cam kết. Nếu B1 không đạt SLO do chi phí policy, báo miss và đưa B3 lên PO; không tăng timeout để cho test pass.

## Quy trình kiểm chứng mỗi PR

1. Chốt commit baseline và patch riêng, clean worktree, image/source hash, migration head và CI. Không benchmark một branch đang bị thay đổi.
2. Dùng isolated DEMO 100/1 k/10 k/50 k, data snapshot/role context tương đương; không lấy production copy. Cùng hardware/network/cache policy/sample count/concurrency. Không chồng browser/profile với timed HTTP. Nếu query vượt budget ghi timeout và dừng case bị ảnh hưởng.
3. API p50/p95/p99+wire/decoded bytes+error rate+throughput; EXPLAIN ANALYZE BUFFERS owner/runtime. Khuyến nghị≥100 successful samples cho tail sau khi baseline chạy ổn, repeated runs với confidence; không coi5 mẫu là capacity proof.
4. Security oracle gồm IDs/counts/facets/version/file quyền, mọi role/scoped SUPER, archive/status/revocation; **0 lỗi phân quyền,0 khác biệt nghiệp vụ**. Pool phải có hai user luân phiên cùng connection; B3 phải old/new cùng snapshot.
5. Pytest, JS unit, TypeScript, ESLint, Ruff, OpenAPI; Playwright UI-01–09 ở 1440×900/768×1024/390×844/375×812; quiz DATA39/39B, G2/G2-R1, upload ClamAV, approval workflow. DB changes: migration+backup/restore drill vào volume trống.
6. Ghi before/after thực tế, raw metrics và sốmiss. Không khẳng định “giữ UI” chỉ dựa build pass; visual/accessibility regression và PO tolerance bắt buộc.
7. Reviewer security/DB và PO duyệt PR cụ thể. Merge/deploy production là approval riêng; có backup, rollback đã thử, monitoring và người chịu trách nhiệm được xác nhận. Không tự deploy.

## Tiêu chí quyết định

Mục tiêu đề xuất: list p95≤500 ms, search≤800 ms, dashboard≤500 ms; mobile field LCP p75≤2,5 s, INP≤200 ms, CLS≤0,1. Lab dùng để so sánh trước/sau; field CWV chỉ xác nhận khi đủ mẫu người dùng thật. Không chấp nhận latency win nếu count/permissions sai dù chỉ 1case.

Đề nghị PO duyệt trước **FE-IMAGE và B1-DASH**, đồng thời cho phép chuẩn bị thiết kế B3 riêng. B2 chỉ lên implementation khi ứng viên có plan win. Chưa yêu cầu người dùng cấp quyền production để hoàn tất audit này.
