# Evidence và cách tái lập PERF-0

Các JSON ở đây chỉ chứa số đo và fixture DEMO, không có body tài liệu nội bộ, mật khẩu, DSN, cookie hoặc token. `manifest.json` ghi SHA-256 và số bytes của từng metric artifact để phát hiện thay đổi. Timestamp JSON dùng UTC; ngày báo cáo dùng Asia/Saigon.

## Đọc kết quả

- `metadata`: commit, image IDs, Docker capacity và hash các source quan trọng.
- `database-inventory`: schema016, settings, actual RLS/functions/indexes và flags runtime. Inventory lấy trước khi tăng scale; `facts-final` là dung lượng cuối ở50k, không thay thế snapshot ban đầu.
- `seed-N`: số lượng fixture sau append, trước control upload ở100. Body lặp rất dễ nén, nhiều loại nội dung; N là tổng contents, không phải tất cả bài đều đã duyệt hoặc thấy được bởi employee.
- `plans-N`: mỗi query owner/runtime một lượt EXPLAIN ANALYZE BUFFERS JSON. Error57014 không có execution plan hoàn chỉnh. Wall ms gồm connection/setup; `Execution Time` chỉ của SQL.
- `http-N`: C1 warmup và samples; p50/p95/p99 success-only, status/error riêng. Khi warmup lỗi chỉ giữ1failure observation và dừng case. Các case lỗi không có percentile thành công. C4 chỉ100/1k, throughput attempted khác successful khi có lỗi.
- `security-N`: baseline same-policy explicitACL reference/owner vs runtime cho4actor ở100/1k. `security-attempt-N` ở10k/50k ghi INCOMPLETE do query timeout, không phải pass.
- `profile-100`: instrument ASGI và cursor, một lượt/endpoint; DB execute khác connection timer, không bao gồm transport mạng.
- `browser-100`:56navigation,10route/4viewport, knowledge5mẫu/viewport. LCP/CLS/Event Timing lab, không phải RUM. `ready_ms` có quiet-window; không gọi là thời gian backend. Incident-source404 của fixture cũ được component xử lý fallback nhưng raw vẫn giữ cờ `ok=false`.
- `bundles`: tất cả45JS/CSS files trong build, không phải một route tải hết. `api-image-source`:35Pythonfiles trùng normalizedLF, versions thực tế từ frozenimage.
- `resources-*`: điểm chụp Docker, gồm localstack cùnghost. BlockIO/NetIO là tích lũy; không phải peak hay per-request throughput.

## Công cụ tái lập

[tools](../tools/) là harness kiểm toán, **không được import vào ứng dụng hoặc production**. Không có tối ưu ứng dụng trong các script này. Chúng mặc định đọc `/audit`, repository mount read-only tại `/repo`, và chỉ cho phép DB tên `jkc_test_perf0`. Fixture gọi DEMO guard, append-only và từ chối shrink. Không disable RLS/trigger hay cấp BYPASSRLS.

1. Dùng checkout riêng của app baseline `a7ae769`, copy bộ tools vào ignored `.local/perf-0`. Không checkout đè một worktree đang chạy phép đo. Giữ bản báo cáo/tools ngoài lần checkout nếu cần.
2. Tạo cluster/volume/project **mới**, ví dụ `jkc-perf0-repro`; không dùng lại volume đang có50k để thử lại100. Không xóa volume cũ. Cổng18181 phải còn trống; có thể dừng riêng stack audit cũ. Không dùng env/volume của `jkc-local` hoặc production.
3. `node .local/perf-0/init.cjs` tạo credentials random mới, từ chối overwrite.env hiện hữu. Không in `docker compose config`, DSN hoặc.env vào report. Frozen API/web tags phải khớp imageIDs trong metadata; nếu rebuild thì ghi IDs mới và xem là lượt đo khác.
4. Basecompose là `deploy/compose.yml`, override `.local/perf-0/compose.yml`, envfile `.local/perf-0/.env`; các service dùng network/volumes theo project. Chạy migration tới016 và `app.seed` qua owner service trong **cluster mới**; API vẫn dùng runtime. Chờ DB/API/web/proxy và scanner thật healthy trước khi đo. Runner profile `audit` dùng image test đã có trong môi trường gốc; nếu thiếu thì build theo Dockerfile.test của baseline, ghi identity mới.
5. Chạy tuần tự100→1k→10k→50k. Mỗi scale: `seed_scale.py N`, `bench.py plans N`, `security_attempt.py N`, `bench.py http N`. Không tiếp tục nếu seed chưa thành công hoặc count không đúng. Security timeout phải ghi thiếu chứng cứ; có thể đo HTTP performance riêng mà **không gọi security pass**. `run_stage.py` dùng ở100/1k sẽ dừng nếu matrix lỗi.
6. Ở100, `bench.py attachment 100` cần chạy sau seed và trước các phép đo đọc để tạo một file/control qua API/ClamAV/workflow thường. Chỉ chạy một lần; control đổi1draft→approved, không đổi tổng content. `bench.py profile 100` đo độc lập, không chồng với timedHTTP.
7. Browser: cài Playwright dependency của baseline; `node .local/perf-0/browser.cjs 100 full`, chỉ sau khi workload khác idle. Cần đúng locale/timezone/viewport/network/CPU trong script. Original campaign không có browser samples ở1k/10k/50k; không suy ra từ browser100.
8. `facts.py` lấy DB capacity cuối. Lưu raw output và IDs/hashes; không copy.env hoặc log chứa nội dung nhạy cảm. Có thể dùng `python -m py_compile` cho harness trước chạy; không tự thay application code để làm phép đo nhanh hơn.

Ví dụ gọi runner cho **project mới**, từ repo root:

```powershell
docker compose --project-name jkc-perf0-repro --env-file .local/perf-0/.env -f deploy/compose.yml -f .local/perf-0/compose.yml --profile audit run --rm --no-deps runner python /audit/bench.py plans 100
```

Compose mount paths dựa trên thư mục `deploy` của base file, do đó copy override đúng `.local/perf-0` như trên. Không dùng standalone override với path mặc định khác.

## Budget và các lần bị loại

SQL probe/runtime API audit có statement cap10s, client HTTP15s, không tăng để che miss. Dashboard có nhiều statement nên tổngrequest có thể vượt15s dù mỗi SQL dưới10s. Sau clienttimeout, harness đợi active runtime query idle; nếu vẫn active sau thêm25s, cancel **read query của chính isolated DB/runtime** rồi ghi intervention. Nếu cancel không kết thúc được thì dừng workload. Không chạy cancellation script với production credentials.

Trong quá trình chuẩn bị có seed SQL lỗi kiểu dữ liệu/placeholder, đã rollback trước dữ liệu đo hợp lệ. Lượt HTTP10k đầu dừng ở safety guard vì dashboard còn active; file checkpoint cuối là lượt chạy lại sau khi thêm cơ chế cancel an toàn cho lab. Không trộn các lượt này vào percentile. DB/ClamAV startup và build không nằm trong sample steady-state. Không có policy/index/application optimization hoặc “after” ẩn trong campaign.

Giới hạn: sample nhỏ, host dùng chung, warmDB, plainHTTP, DEMO text/file rất nhỏ; chưa có all-role/facet matrix ởlarge scale, fieldCWV, realphone, heavy-media/quiz dataset hoặc cold/warm build-time campaign. Xem [Security](../SECURITY_REGRESSION.md) và [Frontend](../FRONTEND_PERFORMANCE.md) trước khi diễn giải thành cam kết production.
