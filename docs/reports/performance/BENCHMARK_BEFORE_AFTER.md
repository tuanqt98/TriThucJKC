# Benchmark trước / sau — PERF-0

**Before: baseline a7ae769. After: N/A — chưa triển khai tối ưu.** Không có phần trăm cải thiện được chứng minh. Số khác nhau giữ a scale là scaling baseline, không phải before/after của một thay đổi.

## Phương pháp

HTTP C1: một request warmup loại khỏi percentile, sau đó30 mẫu ở 100/1 k, tối đa5 ở 10 k/50 k. Dừng case ngay nếu warmup lỗi hoặc sau 2 lỗi ở sample. Với warmup lỗi, giữ 1 failure observation để không mất bằng chứng: đây **không phải5 mẫu thành công**. Percentile nearest-rank, tính trên successful HTTP 200; khi lỗi phải đọc kèm error rate, không dùng success-only p95 như SLO tổng thể. Raw có first request, sample timings, HTTP status hoặc exception class, decoded/wire bytes, encoding/no-store, items/total.

Budget lab:10 s/SQL statement;15 s/client request. Dashboard có nhiều statement nên request có thể dài hơn10 s dù từng statement chưa vượt cap. Large-scale safety cancellation sau client timeout+25 s grace để không chồng request. Không sửa timeout source/production. Timeout là censored measurement, không bằng latency chính xác10 s hay15 s. Không stress tiếp C4 ở 10 k/50 k khi C1 đã không ổn.

Không chạy browser/profile đồng thời với timed HTTP. VM chia sẻ với local stack; warm DB, plain HTTP qua Caddy network; không phải SLO production hay capacity200 người. p99 của 30 hoặc5 mẫu là sample tail, thiếu statistical confidence; cần load campaign lớn hơn sau khi query chạy ổn.

## Fixture

| Tổng contents | Versions | Approved versions | Pending | Drafts | Restricted contents |
|---:|---:|---:|---:|---:|---:|
| 100 | 113 | 67 | 17 | 29 | 25 |
| 1000 | 1158 | 798 | 102 | 258 | 250 |
| 10000 | 11587 | 7996 | 1003 | 2588 | 2500 |
| 50000 | 57938 | 39990 | 4998 | 12950 | 12500 |

100 có upload/submit/approve control sau seed: chuyển1 draft thành approved, số content không đổi (approved68/drafts28 khi đo100). Các scale sau đã chứa control này. Counts là tổng cả DOCUMENT/ARTICLE/INCIDENT_GUIDE, không phải50.000 bài được employee xem; ACL/status/archive làm visible subset nhỏ hơn. Có2 department,5 process,4 actor,4 visibility, ACL cross-department, versions v1/v2, archived và 1 attachment thật. Text DEMO lặp rất nén được; không đại diện kho media thực.

## SQL cùng context

| Contents | Query | Owner Execution Time ms | Runtime Execution Time ms |
|---:|---|---:|---:|
| 100 | article_page | 5.903 | 78.639 |
| 100 | article_count | 5.057 | 77.518 |
| 100 | article_search | 7.619 | 356.69 |
| 100 | library | 10.308 | 210.084 |
| 1000 | article_page | 22.898 | 928.057 |
| 1000 | article_count | 25.177 | 802.944 |
| 1000 | article_search | 39.9 | 3,714.636 |
| 1000 | library | 56.297 | 2,167.816 |
| 10000 | article_page | 246.283 | 7,943.132 |
| 10000 | article_count | 279.24 | 8,797.087 |
| 10000 | article_search | 425.355 | TIMEOUT (57014; wall 24,335.666 ms) |
| 10000 | library | 549.173 | TIMEOUT (57014; wall 10,023.135 ms) |
| 50000 | article_page | 1,698.596 | TIMEOUT (57014; wall 10,165.072 ms) |
| 50000 | article_count | 1,135.463 | TIMEOUT (57014; wall 10,016.879 ms) |
| 50000 | article_search | 2,316.019 | TIMEOUT (57014; wall 10,020.846 ms) |
| 50000 | library | 6,344.025 | TIMEOUT (57014; wall 10,296.429 ms) |

Execution Time chỉ có ở EXPLAIN thành công. Owner reference có explicit ACL và không chạy API. Runtime không BYPASSRLS. Mỗi role/query/scale một EXPLAIN, không có DB p95. Timeout records không có plan hoàn chỉnh.

## HTTP 100 contents

| Endpoint case | n / errors | p50 ms | p95 ms | p99 ms | Max decoded bytes |
|---|---:|---:|---:|---:|---:|
| dashboard | 30 / 0 | 663.052 | 738.901 | 832.669 | 6,763 |
| library | 30 / 0 | 252.478 | 280.756 | 286.652 | 22,481 |
| search_common | 30 / 0 | 498.303 | 539.226 | 539.672 | 25,425 |
| search_rare | 30 / 0 | 191.609 | 284.658 | 657.798 | 248 |
| articles | 30 / 0 | 186.005 | 203.422 | 210.194 | 24,919 |
| incidents | 30 / 0 | 183.685 | 209.284 | 211.834 | 24,990 |
| documents | 30 / 0 | 190.439 | 258.581 | 261.415 | 23,963 |
| workspace | 30 / 0 | 95.176 | 109.094 | 111.012 | 96,067 |
| approvals | 30 / 0 | 57.362 | 64.613 | 67.103 | 5,957 |
| learning | 30 / 0 | 34.337 | 37.942 | 38.416 | 494 |
| detail | 30 / 0 | 37.687 | 53.026 | 80.359 | 1,097 |

C4: 20 attempted requests, 0 errors (0%); attempted throughput 8.898 req/s, successful throughput 8.898 req/s; **success-only** p95 666.337 ms. Includes fresh HTTP-client setup per request.

## HTTP 1,000 contents

| Endpoint case | n / errors | p50 ms | p95 ms | p99 ms | Max decoded bytes |
|---|---:|---:|---:|---:|---:|
| dashboard | 30 / 0 | 6,756.909 | 8,252.792 | 8,712.351 | 6,787 |
| library | 30 / 0 | 2,169.951 | 2,368.897 | 2,505.325 | 22,525 |
| search_common | 30 / 0 | 4,838.93 | 4,988.137 | 5,115.355 | 25,471 |
| search_rare | 30 / 0 | 1,517.197 | 1,621.897 | 1,634.477 | 248 |
| articles | 30 / 0 | 1,703.288 | 2,267.992 | 2,347.739 | 24,974 |
| incidents | 30 / 0 | 1,648.081 | 1,715.194 | 1,743.556 | 25,046 |
| documents | 30 / 0 | 1,685.767 | 1,770.553 | 1,780.06 | 24,955 |
| workspace | 30 / 0 | 754.131 | 788.797 | 798.873 | 975,539 |
| approvals | 30 / 0 | 158.503 | 167.94 | 180.088 | 25,327 |
| learning | 30 / 0 | 33.016 | 36.196 | 36.581 | 494 |
| detail | 30 / 0 | 37.715 | 54.716 | 90.923 | 1,097 |

C4: 20 attempted requests, 4 errors (20%); attempted throughput 0.695 req/s, successful throughput 0.556 req/s; **success-only** p95 8,226.952 ms. Includes fresh HTTP-client setup per request.

## HTTP 10,000 contents

| Endpoint case | n / errors | p50 ms | p95 ms | p99 ms | Max decoded bytes |
|---|---:|---:|---:|---:|---:|
| dashboard | 1 / 1 | N/A | N/A | N/A | 0 |
| library | 1 / 1 | N/A | N/A | N/A | 121 |
| search_common | 1 / 1 | N/A | N/A | N/A | 121 |
| search_rare | 1 / 1 | N/A | N/A | N/A | 121 |
| articles | 1 / 1 | N/A | N/A | N/A | 0 |
| incidents | 1 / 1 | N/A | N/A | N/A | 0 |
| documents | 1 / 1 | N/A | N/A | N/A | 0 |
| workspace | 1 / 1 | N/A | N/A | N/A | 121 |
| approvals | 5 / 0 | 1,242.58 | 1,257.39 | 1,257.39 | 244,504 |
| learning | 5 / 0 | 34.033 | 34.828 | 34.828 | 494 |
| detail | 5 / 0 | 36.201 | 36.446 | 36.446 | 1,097 |

Safety intervention: dashboard — client already timed out, still-active read query cancelled only in isolated audit DB after an additional25 s grace. Case remains censored/error; no pass claimed.

## HTTP 50,000 contents

| Endpoint case | n / errors | p50 ms | p95 ms | p99 ms | Max decoded bytes |
|---|---:|---:|---:|---:|---:|
| dashboard | 1 / 1 | N/A | N/A | N/A | 121 |
| library | 1 / 1 | N/A | N/A | N/A | 121 |
| search_common | 1 / 1 | N/A | N/A | N/A | 121 |
| search_rare | 1 / 1 | N/A | N/A | N/A | 121 |
| articles | 1 / 1 | N/A | N/A | N/A | 121 |
| incidents | 1 / 1 | N/A | N/A | N/A | 121 |
| documents | 1 / 1 | N/A | N/A | N/A | 121 |
| workspace | 1 / 1 | N/A | N/A | N/A | 121 |
| approvals | 5 / 0 | 6,354.086 | 6,823.976 | 6,823.976 | 1,209,828 |
| learning | 5 / 0 | 35.973 | 39.121 | 39.121 | 494 |
| detail | 5 / 0 | 40.228 | 41.076 | 41.076 | 1,097 |

## Đánh giá mục tiêu

- 100 C1: list/library p95=280,756 ms đạt500; search common 539,226 ms đạt800; dashboard738,901 ms không đạt500. C4library p95=666,337 ms không đạt500.
- 1 k C1: library 2.368,897 ms, search common 4.988,137 ms, dashboard8.252,792 ms đều không đạt. C4 có 4/20 lỗi, không được tuyên bố đạt dựa trên percentile của 16 success.
- 10 k/50 k: xem từngcase/error ở bảng; thiếu successful list/search observations thì **không đạt/không xác nhận SLO**, không suy diễn latency từ owner.
- Mobile375 knowledge tại100: lab LCP p75=3.808 ms không đạt2,5 s. Mobile390=2.088 ms trong lab. FieldCWV/INP chưa đo; không có kết luận production pass.
- Baseline ACL matrix100/1k0 ID diff cho 4actors; large-scale matrix không hoàn tất nếu timeout. Chưa có after-equivalence vì chưa có patch.

## Khung so sánh sau duyệt

| Chỉ số | Before | After | Kết luận cải thiện |
|---|---|---|---|
| API/DB/CWV | Các bảng và raw evidence này | N/A | Chưa có |
| CPU/RAM/IO/images/build | Infrastructure audit | N/A | Chưa có |
| ACL/business equivalence | Baseline scope ở Security report | N/A | Chưa có old/new diff |

Sau mỗi PR, dùng cùng dataset snapshot/hardware/cache/network/concurrency và tăng số mẫu phù hợp; lưu cả errors và raw. Không ghép số lịch sử DATA20 vào cột before hiện tại.
