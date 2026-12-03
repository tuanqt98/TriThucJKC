# PostgreSQL và RLS — PERF-0

Baseline `a7ae769`, PostgreSQL 17.11, migration `016`. Không thay policy, function, index hoặc quyền. Xem [bảng số đo](BENCHMARK_BEFORE_AFTER.md) và các `evidence/plans-*.json`: đây là EXPLAIN **ANALYZE**, không chỉ estimated plan.

## Kết luận có bằng chứng

Ở 1.000 nội dung, cùng SQL, cùng tham số và user context, trang article mất 22,898 ms bằng owner và 928,057 ms bằng runtime; count 25,177/802,944 ms; search 39,900/3.714,636 ms; library 56,297/2.167,816 ms. Owner chỉ là đối chứng explicit ACL, không phải cách chạy API.

Runtime có `rolsuper=false`, `rolbypassrls=false`, `rolcreatedb=false`, `rolcreaterole=false`; không có user context thì đọc 0 contents. Inventory lưu toàn bộ policy/function/index thực tế. Không dùng thời gian owner làm cam kết tốc độ sau tối ưu.

Ở 1.000 nội dung, runtime page/count/search/library lần lượt có 24.750/23.853/113.205/64.519 shared hit blocks, **0 shared read blocks và 0 temp blocks** ở root plan. Đây là các lần truy vấn buffer đã ấm. Chi phí kiểm tra quyền và lượng công việc lặp lại đáng điều tra hơn giả thuyết disk chậm. Không suy ra disk luôn nhanh từ một warm run.

`contents` và `content_versions` có row policy, trong đó `version_read` dùng `jkc_version_read(id)` với đối số theo dòng. Các helper `jkc_version_read`, `jkc_acl_for`, `jkc_review` đã là STABLE SECURITY DEFINER ở baseline; migration 016 thêm nhánh SUPER_ADMIN tường minh. STABLE không biến mọi lời gọi với ID khác nhau thành một kết quả được cache cho statement. **Chưa đo trực tiếp số lần gọi function** (`track_functions` hiện tắt); chênh lệch owner/runtime và filter trong plan là bằng chứng chi phí quyền, chưa phải attribution chính xác cho từng helper.

Plans raw cho thấy cả Seq Scan và Index Scan, node estimates/actual rows, loops, sort, filter và buffer. Không kết luận mọi Seq Scan là lỗi: nhiều bảng nhỏ và term phổ biến có selectivity thấp. Số `Actual Rows` ở node có loops là trung bình mỗi loop; không cộng các node parent/child thành tổng I/O. Các query bị statement timeout không có actual plan hoàn chỉnh và được ghi error/censored.

Ví dụ cardinality ở 1 k: runtime article count Hash Join ước lượng20 nhưng thực tế168 dòng (1 loop); search Bitmap Heap Scan trên content_versions ước lượng1 nhưng thực tế580 dòng (1 loop); library Nested Loop ước lượng40/thực tế329. Sai lệch này có thể ảnh hưởng lựa chọn join/scan; chưa đủ để kết luận chỉ ANALYZE là cách sửa, vì fixture đã ANALYZE sau mỗi lần tăng scale. Node dưới LIMIT trả12 không được dùng như bằng chứng thống kê sai nếu parent dừng sớm.

Ở10 k, runtime page/count vẫn hoàn tất EXPLAIN 7.943,132/8.797,087 ms, nhưng HTTP legacy endpoint chạy cả page+count nên có thể vượt clientbudget15 s. Search/library runtime timeout10 s/statement. Ở50 k, cả4runtime probes timeout; owner page/count/search/library cũng tăng lên1.698,596/1.135,463/2.316,019/6.344,025 ms. Vì owner cũng chậm khi scale lớn, không quy mọi chi phí cho RLS: scoped aggregates/facets/search và lượng dữ liệu xử lý vẫn cần tối ưuB1.

## Index đã tồn tại và khoảng trống

| Nhu cầu | Baseline thực tế | Quyết định tại Gate |
|---|---|---|
| Search tiếng Việt | Migration 014: normalized generated search text, partial approved GIN trigram; code/title trigram bổ sung | Không tạo lại GIN trùng lặp |
| Bộ phận/loại | `idx_contents_owner(owner_department_id,kind)` | Đánh giá cùng ACL và selectivity trước index mới |
| Version/status | `idx_versions_content(content_id,status,version_number DESC)`; current published pointer | Giữ version đang ban hành, không lấy bản nháp mới nhất |
| Công đoạn | `content_processes` PK; index incidents process/equipment/date | Chỉ đề xuất thứ tự cột mới sau plan lọc chọn lọc |
| Thiết bị/thẻ | Migration 014 có equipment partial và version-tag lookup | Không giả định đang thiếu index |
| Ngày cập nhật/duyệt | Sort ngày và tie-break ID cần đối chiếu filtered plan | B2 thử index ứng viên trên lab sau duyệt, đo write overhead |
| Vị trí công việc | Inventory không tìm thấy column job/position tương ứng | Chưa có cơ sở tạo index; cần đặc tả mô hình nếu nghiệp vụ yêu cầu |

## Phương án cần duyệt

- **B1** giảm query lặp ở dashboard và search, vẫn dùng runtime/RLS. Có thể làm độc lập với policy.
- **B2** chọn index dựa trên plan, không hứa index loại bỏ chi phí RLS; non-leakproof expression có thể bị security barrier hạn chế pushdown.
- **B3** thiết kế riêng tập quyền/scoped IDs có thể tái sử dụng trong statement; đối chiếu ID, total, facets và file ACL đầy đủ trước lập trình. Cẩn thận recursion contents↔versions, SECURITY DEFINER/search_path, owner bypass và thay đổi semantics SUPER_ADMIN. Không gắn LEAKPROOF/PARALLEL SAFE để ép planner nếu chưa có review bảo mật.

Lợi ích/rủi ro/rollback/test cụ thể tại [backlog B1/B2/B3](OPTIMIZATION_BACKLOG.md). **B3 phải được PO phê duyệt riêng trước khi viết code.** Không cung cấp migration tối ưu trong audit này.

Tham chiếu: [PostgreSQL 17 RLS](https://www.postgresql.org/docs/17/ddl-rowsecurity.html), [function attributes](https://www.postgresql.org/docs/17/sql-createfunction.html), [đọc EXPLAIN](https://www.postgresql.org/docs/17/using-explain.html). Execution Time của EXPLAIN không bao gồm toàn bộ transport HTTP.
