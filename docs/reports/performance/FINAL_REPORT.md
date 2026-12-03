# PERF-0 — Bàn giao kiểm toán và đề xuất

**Dừng Gate PERF-0 theo master task. Chưa sửa logic ứng dụng, policy/index/privilege, chưa merge hay deploy.** Baseline a7ae769 trên ui/workspace-redesign, audit riêng audit/perf-0. Chỉ hồ sơ và công cụ đo DEMO được thêm; không chứa credentials/dữ liệu nội bộ.

## Quyết định từ bằng chứng

- **DB và kiểm tra quyền chi phối các request đã đo.** Ở 1.000 nội dung: Kho tri thức p95≈2,37 s, tìm kiếm≈4,99 s, Dashboard≈8,25 s. Cùng SQL, owner/runtime chênh rõ dù buffer đã ấm. Chưa có bằng chứng chỉ cần tăng RAM, thêm index hoặc pool sẽ giải quyết hết.
- **Dashboard làm nhiều việc thừa:** profile employee ở 100 nội dung có 13 SQL, gồm 8 query chính qua4 lần gọi listing;3 lần tải page body chỉ để lấy total. B1-DASH là đề xuất API có cơ sở rõ.
- **Ảnh public có cơ sở để tối ưu sớm:**879,7 KB ảnh trong lần tải Kho tri thức đầu; mobile375 có LCP p75 lab≈3,81 s. FE-IMAGE có thể giảm dữ liệu tải nhưng cần duyệt độ sai khác hình ảnh và đo lại.
- **API quản lý còn trả danh sách không giới hạn:** workspace payload≈976 KB decoded ở 1.000 nội dung. Cần B1-PAGE/DTO, giữ workflow, revision và total đúng phạm vi.
- **Dữ liệu lớn chưa đáp ứng:** phép đo10 k/50 k có timeout và lỗi thực tế, thiếu mẫu thành công để chứng nhận p95 hoặc capacity. Ma trận ACL ở 100/1 k:4 actor,0 ID khác biệt; ma trận lớn hơn chưa hoàn tất.

## Hồ sơ bàn giao

| Tài liệu | Nội dung |
|---|---|
| [BASELINE](BASELINE.md) | HEAD/branch/CI/migration, lịch sử và môi trường |
| [DATABASE_RLS_ANALYSIS](DATABASE_RLS_ANALYSIS.md) | Plans owner/runtime, buffer, policy/index hiện hữu |
| [API_PERFORMANCE](API_PERFORMANCE.md) | Routes thật, paging/search/payload/profile/pool/files |
| [FRONTEND_PERFORMANCE](FRONTEND_PERFORMANCE.md) |4 viewport, CWV lab, bundles/assets/waterfall và gaps |
| [INFRASTRUCTURE_AUDIT](INFRASTRUCTURE_AUDIT.md) | Docker/resources/images/cache/log/disk |
| [BENCHMARK_BEFORE_AFTER](BENCHMARK_BEFORE_AFTER.md) |4 scale, p50/95/99/errors/throughput; after N/A |
| [SECURITY_REGRESSION](SECURITY_REGRESSION.md) | Baseline CI/ACL/ClamAV và matrix chưa hoàn tất |
| [OPTIMIZATION_BACKLOG](OPTIMIZATION_BACKLOG.md) | Evidence/cause/approach/benefit/risk/rollback/test từng đề xuất |
| [IMPLEMENTATION_PLAN](IMPLEMENTATION_PLAN.md) | PR nhỏ, dependency, approval và acceptance gates |
| [Evidence/protocol](evidence/README.md) | Raw metrics DEMO, hash manifest và reproduction tools |

## Phạm vi chưa chứng minh

Chưa có tối ưu hay after benchmark, field CWV/INP/RUM, actual low-end phone, React commit/hydration attribution, controlled build time, cold DB/peak I/O/log growth, media-heavy/quiz-large fixture, full HR/SUPER/facet matrix ở large-scale, hay production capacity. Timeout là kết quả hữu ích nhưng không thay thế security equivalence đầy đủ. CI là baseline coverage, phải chạy lại toàn bộ test bắt buộc sau thay đổi.

## Đề nghị PO

Duyệt gói đầu **FE-IMAGE + DATA20-B1a (dashboard)** theo tiêu chí từng PR; sau đó B1 paging/search và B2 ứng viên index có đo. **DATA20-B3 RLS cần PO duyệt riêng thiết kế bảo mật trước lập trình**. Rollback và acceptance tại backlog; không trộn B1/B2/B3 hoặc đổi runtime thành owner.

Không tối ưu tiếp khi chưa được duyệt. Merge/deploy production sẽ là quyết định riêng sau PR review, CI, benchmark và security equivalence. Không dùng việc tăng timeout để che miss.
