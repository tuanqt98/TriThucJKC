# PERF-0 — Baseline kiểm toán

Ngày 03/12/2026 (Asia/Saigon). **Audit/design only; dừng Gate PERF-0.**

| Mốc | Đã xác minh |
|---|---|
| Baseline app HEAD | a7ae769eea29a5b87cfde720110103552f72afd5 |
| Nhánh app | ui/workspace-redesign; working tree sạch trước audit |
| Nhánh audit | audit/perf-0, tách từ baseline |
| origin/main | 87dfe582815b347a883908be24f905ad5a0b2099 |
| PR20 | [Redesign management workspaces and taxonomy catalog](https://github.com/tuanqt98/TriThucJKC/pull/20), OPEN, chưa merge |
| PR cũ | #11 DATA20 draft, #10 touch44 trên base cũ feature/ui-approvals; không dùng làm HEAD |
| CI baseline | [46870555904](https://github.com/tuanqt98/TriThucJKC/actions/runs/46870555904), foundation/postgres17/staging-acceptance xanh |
| DB schema | Alembic016, PostgreSQL 17.11 |
| App versions | Next 16.4.6, React 19.3.1; FastAPI 0.128.8, psycopg3.2.13, uvicorn0.39.0 |

Frozen image IDs, dependency versions, source SHA và environment facts ở evidence. So sánh35 Python files trong API image với repo normalized LF: tất cả trùng. Không đồng nhất API image build date cũ với source khác; đã kiểm tra nội dung. Web image baseline theo accepted build/CI, không rebuild trong timed campaign.

## Đối chiếu tài liệu và lịch sử

Đã xem DATA20 historical spec/baseline, UI-05/05B/UI-09 reports, search/learning docs, actual schema/RLS/ACL, compose/Caddy. Historical DATA20 commit47597a6 tháng 11 ghi≈818 approved ARTICLE/1.639 contents,9 page fetch≈6,7 s, owner≈5 ms/runtime≈350 ms. Đây **không phải baseline hiện tại**. Repo hiện có migration014–015 và /api/v1/library server paging/facets. Knowledge initial chỉ 1main library page và 1recent articles request, không còn9 page loop. Tài liệu starter cũ không mô tả đầy đủ tính năng đang có.

## Môi trường thử riêng

Project jkc-perf0, DB jkc_test_perf0, network/volumes/new credentials riêng; không production copy. API runtime, owner chỉ fixture/SQL reference. Thực thi RLS/DEMO guard/ClamAV thật, không bypass. Host Docker 4 vCPU/~5,79 GiB dùng chung local stack; lab HTTP 18181 bind loopback, local site18080 được giữ riêng.

Fixture tổng 100/1 k/10 k/50 k, append-only không shrink/delete. Nhiều kind/status/department/process/visibility/version, archived và attachment control. Text lặp rất nén được, 4 actor, 2 course: không đại diện mọi media/quiz/user load thực tế. Protocol, budgets, p50/95/99/error rate/throughput và bảng full ở [benchmark](BENCHMARK_BEFORE_AFTER.md). Không có after vì chưa tối ưu.

## Kết quả chính

1. 1 k: dashboard p95=8.252,792 ms; library=2.368,897 ms; search common=4.988,137 ms. Không đạt500/500/800 ms.
2. 1 k cùng SQL article page: owner 22,898 ms/runtime 928,057 ms; library 56,297/2.167,816 ms; warm buffer, không disk read ở những root plans này.
3. 10 k/50 k có timeout và thiếu mẫu thành công; giữ errors/censored, không tạo p95 giả hoặc nâng timeout để pass.
4. Profile100dashboard13 SQL, DB 673/735 ms; connection8–10 ms là chi phí phụ.
5. Mobile375knowledge lab LCP p75=3.808 ms; ảnhpublic879.700 bytes. Chưa có field INP/RUM hoặc React commit trace.
6. ACL baseline4actor100/1k0 ID diff; lớn hơn timeout thì chưa hoàn tất. CI baseline143pytestPG17 và 143PG16, HTTPS staging30browserpass; không thay thế regression sau patch.

Xem [FINAL_RE PO RT](FINAL_REPORT.md), [backlog](OPTIMIZATION_BACKLOG.md), [kế hoạchPR](IMPLEMENTATION_PLAN.md) và [protocol/evidence](evidence/README.md). Các khoảng trống đo được ghi rõ; không tuyên bố production ready hoặc hoàn tất tối ưu.
