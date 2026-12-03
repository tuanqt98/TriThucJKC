# Next.js / React — PERF-0

Frozen production image của baseline, Next 16.4.6, React 19.3.1. Browser cold HTTP cache, DB/OS đã ấm. Viewports desktop1440×900, tablet768×1024, mobile390×844 và 375×812. Mobile giả lập CPU 6x, down1,6Mbps/up0,75Mbps/RTT150 ms; không đại diện thiết bị vật lý hay field RUM.

`evidence/browser-100.json` có 56 navigation: 10 route trên 4 viewport, riêng knowledge 5 lượt/viewport. Resource timing, DOM, JS heap, lỗi, overflow và API waterfall được lưu. Screenshot audit giữ local; không dùng screenshot làm thay thế regression. Không có thay đổi UI trong Gate0.

## CWV lab

Knowledge ở 100 nội dung, p75 nearest-rank của **5 mẫu**:

| Viewport | LCP p75 ms | CLS p75 | Event Timing max mỗi lượt, p75 ms |
|---|---:|---:|---:|
| Desktop | 132 | 0,0452 | 32 |
| Tablet | 128 | 0,0261 | 24 |
| Mobile390 | 2.088 | 0 | 56 |
| Mobile375 | 3.808 | 0 | 80 |

Mobile375 không đạt ngưỡng LCP 2,5 s trong lab này. Event Timing từ thao tác gõ/tìm kiếm là **INP proxy**, không phải field INP p75; không công bố đạt INP production. CLS ở knowledge dưới0,1, nhưng chưa đủ dữ liệu khẳng định toàn site đạt field p75. Các route khác chỉ 1 lượt/viewport nên không có p75 đáng tin cậy. API ready/content ready khác LCP: LCP có thể là khung/tiêu đề xuất hiện sớm trước danh sách đã tải xong.

## Waterfall và assets

Knowledge initial có 6 API requests: taxonomy, auth/me, library, processes, articles recent và notifications. **Một request chính library**, không phải tải9 trang lịch sử DATA20. Desktop lượt đầu library kết thúc khoảng576 ms, recent articles khoảng648 ms. Recent/sidebar có thể trì hoãn nếu trace chứng minh ảnh hưởng critical path; không bỏ tính năng hoặc che skeleton bằng tăng timeout.

Lượt knowledge desktop đầu tải1.227.034 bytes subresources (không gồm HTML), trong đó ảnh879.700 encoded bytes≈72%:

| Public DEMO illustration | Bytes |
|---|---:|
| flexo | 177.488 |
| finishing | 163.680 |
| offset | 150.592 |
| prepress | 140.846 |
| quality | 130.076 |
| digital | 117.018 |

Các ảnh public dùng `Image unoptimized` dù card/recent chỉ cỡ180/72px. **FE-IMAGE** có bằng chứng tốt cho responsive variants, sizes/loading đúng, giữ layout và alt. Chưa tạo derivative hay thay ảnh trong audit. Nếu lossy compression cần PO chấp nhận sai khác hình ảnh; không hứa pixel-diff0 sau nén. Private attachments tiếp tục qua authenticated download/no-store, không đưa vào public image cache. Next default optimizer không forward auth headers.

Bundle inventory45 file JS/CSS (tổng build, **không phải một route tải tất cả**). Hai JS chunk lớn nhất229.052/179.507 decoded bytes; gzip71.681/48.415. CSS lớn nhất119.100 decoded/gzip22.517. Route-specific resources ở browser evidence đáng tin hơn cộng mọi chunk. Có build font/CSS resources trong raw waterfall, chưa chứng minh font là nút thắt.

## Render, state và phạm vi chưa đo

Không có JS exception hoặc horizontal overflow trong 56 navigation. Bốn mẫu incident-detail có `ok=false` do endpoint nguồn incident trả404 với guide DEMO cũ: component chủ động xử lý404 để hiện fallback; raw vẫn giữ cờ lỗi, không xóa hay gọi là regression mới.

Đã xem state/effect: knowledge debounce và abort hiện hữu; mine/approvals tải array rồi lọc ở client. Chưa chạy React development Profiler commit trace/hydration CPU attribution; không kết luận re-render là nguyên nhân chính hay tự thêm useMemo/useCallback/dynamic import. Production browser timing/heap không tương đương React commit count. Sau B1-PAGE, đánh giá virtualization nếu DOM thực sự lớn; list12 cards hiện chưa cần virtualization.

Kiểm tra sau tối ưu: UI-01…09, desktop/tablet/2mobile, keyboard/focus/aria/loading/error, search race/back navigation, approval và Vietnamese content. Giữ font/layout đã nghiệm thu. Thiết lập RUM privacy-safe sau duyệt, không gửi query nội bộ/nội dung hay user identity ra analytics công cộng.

Tham chiếu: [Next Image API](https://nextjs.org/docs/app/api-reference/components/image). Xem **FE-IMAGE, FE-TRACE** trong [backlog](OPTIMIZATION_BACKLOG.md).
