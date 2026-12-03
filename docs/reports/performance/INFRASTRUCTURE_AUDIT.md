# Docker và hạ tầng — PERF-0

Không thay cấu hình ứng dụng hoặc production. Evidence: `metadata.json`, `resources-*.json`, `facts-final.json`, `bundles.json`, `api-image-source.json`. Các snapshot là điểm đo; không đại diện peak CPU/RAM hoặc bảo đảm capacity.

## Năng lực lab và tài nguyên trước tối ưu

Docker VM: **4 vCPU / 6.217.277.440 bytes RAM (~5,79 GiB)**, engine29.8.1. Host còn chạy project `jkc-local` trong lúc audit. Không đọc được thông số RAM/CPU vật lý bằng CI M; không giả định hardware production tương đương.

| Thành phần | Quan sát lab trước tối ưu | Sau tối ưu |
|---|---|---|
| API image | 327.952.157 bytes | N/A — chưa tối ưu |
| Web standalone image | 345.302.757 bytes | N/A |
| PostgreSQL image | 421.327.148 bytes | N/A |
| ClamAV image | 405.489.476 bytes | N/A |
| Caddy image | 82.849.287 bytes | N/A |
| DB ở snapshot1 k đang chạy query | CPU 96,88%, RAM 54,41 MiB | N/A |
| API cùng snapshot | CPU 1,12%, RAM≈77 MiB | N/A |
| Web cùng snapshot | RAM≈104 MiB | N/A |
| ClamAV audit cùng snapshot | RAM≈955 MiB | N/A |
| Proxy cùng snapshot | RAM≈22 MiB | N/A |

PostgreSQL snapshot warm-query gần1 core trong VM4 core, trong khi API CPU thấp, phù hợp với profile DB chi phối. Không đủ bằng chứng khẳng định toàn host CPU saturated, memory leak hay OOM. BlockIO ở docker stats là số tích lũy container từ lúc khởi động, không phải tốc độ disk trong request. EXPLAIN 1 k ghi0 shared reads/0 temp blocks; cần cold-cache/I/O tracing riêng nếu điều tra storage.

## Disk, build, log và kết nối

- Inventory ban đầu:38 images tổng 15,22 GB, BuildKit387 records tổng 31,99 GB (tool báo reclaimable21,46 GB). **Không prune, không xóa image/build artifact/volume.** Reclaimable không đồng nghĩa được phép xóa.
- ỔC còn12.676.603.904 bytes (~11,8 GiB); ổD còn khoảng392 GB. Đây là rủi ro dung lượng host, chưa chứng minh là nguyên nhân của runtime RLS latency. Docker volume/image storage có thể nằm khác ổ repo.
- Baseline CI có build thành công. Audit tái sử dụng frozen image nên **không có controlled cold/warm build-time benchmark**; wall time của một CI job không được gọi là build time thuần.
- API một uvicorn process theo command hiện tại; không có psycopg pool. `max_connections`, `shared_buffers`, `work_mem`, effective cache và parallel settings nằm trong database inventory. Tăng worker/pool có thể làm DB contention và connection pressure nặng hơn; không tăng mù quáng.
- Các service audit ở snapshot có restart count0; logger `json-file`, chưa khai báo max-size/max-file ở inspected config. Chưa đo tốc độ tăng log/bytes theo ngày; đề xuất rotation/retention phải được duyệt trước khi đổi cấu hình. Không in raw env/log ứng dụng có thể chứa nội dung nội bộ.
- Caddy baseline đã `encode zstd gzip`; HTTP raw có content encoding/wire bytes. Không đề xuất bật nén như một tối ưu mới. Giữ upload limit và private-file cache policy.
- Fresh ClamAV lab mất khoảng11 phút để sẵn sàng; DB/bootstrap khoảng4,5 phút. Không bypass health/scanner và không đưa thời gian khởi động này vào latency steady-state. Hai ClamAV local+audit chiếm RAM đáng kể trên host dùng chung.

## Dữ liệu và vòng đời môi trường

Chỉ tạo database `jkc_test_perf0` trong project/network/volumes mới `jkc-perf0`, không dùng production. Fixture append100→1 k→10 k→50 k, nhiều version/status/department/process/visibility và 1 file DEMO qua scanner thật. Body text1 KB lặp nên nén tốt, file nhỏ; **không đại diện kho PDF/video thực tế**. Database/relation sizes và attachment row count cuối đợt nằm trong `facts-final.json`; cần bổ sung file-size distribution và WAL/retention khi có dữ liệu đại diện đã được phép sử dụng.

Sau audit có thể dừng các container **chỉ project `jkc-perf0`** để trả tài nguyên; giữ nguyên volume và frozen images cho review/reproduce. Không `down -v`, không `system prune`, không chạm `jkc-local`. Cổng lab18181 chỉ bind127.0.0.1, khác local18080.

Dung lượng DB cuối ở 50 k: **146.454.195 bytes (~139,67 MiB)**, từ `facts-final.json`. Đây là database fixture, không gồm dung lượng Docker image/cache hoặc tổng upload volume. Có1 attachment DEMO nhỏ; chưa có distribution file-size thực tế. Snapshot cuối cùng vẫn là **before optimization**, không phải một cột after.

Đề xuất INFRA/POOL tại [backlog](OPTIMIZATION_BACKLOG.md) gồm lợi ích, rủi ro, rollback và bộ test; chưa thực hiện. Không có bảng after resource hợp lệ cho đến khi có PR tối ưu được duyệt và đo lại cùng điều kiện.

Kết thúc audit: đã dùng `docker compose stop` chỉ với project `jkc-perf0`; giữ nguyên containers, volumes và images. Website `jkc-local` ở18080 được kiểm tra readiness HTTP200 sau khi dừng lab. Không merge/deploy hay xóa dữ liệu.
