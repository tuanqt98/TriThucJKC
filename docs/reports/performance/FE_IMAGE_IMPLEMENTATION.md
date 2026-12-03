# FE-IMAGE — responsive public illustrations

PO đã cho phép triển khai gói đề xuất đầu sau Gate PERF-0. Hạng mục này chỉ thay cách tải sáu ảnh DEMO public trên Dashboard và Kho tri thức; không đổi workflow, ACL hoặc private attachments. PR độc lập với DATA20-B1a và B3.

## Thay đổi

- Tạo sẵn các biến thể lossless WebP ở96/192/384px và giữ ảnh gốc cho kích thước lớn. Bỏ biến thể nếu nặng hơn ảnh gốc. Không thêm bước nén mất dữ liệu; resize vẫn thay đổi độ phân giải, vì vậy cần kiểm tra hình ảnh tại kích thước hiển thị.
- Loader chỉ nhận sáu đường dẫn có trong manifest cố định, không proxy URL người dùng và không đọc file có xác thực. Next Image tạo srcset; sizes phân biệt list/grid/mobile, hero ẩn ở mobile chỉ yêu cầu biến thể nhỏ.
- URL biến thể có hash nội dung; chỉ thư mục public responsive được cache immutable. Private downloads tiếp tục giữ auth/no-store. Không bật shared cache cho API.
- Không xóa ảnh gốc; rollback bằng revert các tham chiếu loader và cấu hình riêng. Generator chạy bằng `node starter/apps/web/scripts/generate-public-illustrations.mjs` từ root, dùng Sharp đang khóa trong package-lock của Next.

## Kiểm chứng và ngưỡng

Baseline đo tại `a7ae769`: knowledge first load desktop có879.700 encoded bytes ảnh; mobile375 LCP p75 lab3.808ms. Đây là số trước, không tự coi asset resize là chứng minh latency đạt mục tiêu.

Chạy typecheck, ESLint, production build và CI regression bắt buộc; kiểm tra hash/byte cap và decoded pixels so với ảnh gốc được resize cùng kích thước. So sánh browser trên cùng fixture100,4viewport,5knowledge samples/viewport, cold HTTP cache, network/CPU giống PERF-0. Kiểm tra list/grid, ảnh load thành công, layout, alt, keyboard và private file cache boundary. Số đo after và kết quả CI có trong phần nghiệm thu bên dưới; không tăng timeout để làm test pass.

Mục tiêu thử: giảm≥50% image transfer mobile mà giữ bố cục và chất lượng hiển thị, lab LCP mobile p75≤2,5s; nếu không đạt phải báo miss. Field CWV/INP chưa có RUM nên không chứng nhận từ lab.

## Kết quả nghiệm thu — 03/12/2026

Code commit `6931f6e`; [CI 47033603463](https://github.com/tuanqt98/TriThucJKC/actions/runs/47033603463) xanh cả foundation, PostgreSQL17 và HTTPS staging acceptance:143 backend tests trên mỗi PG16/17, frontend/static checks,30 browser tests và real antivirus/restore drill. Production image build thành công. Cả24 biến thể đạt kiểm tra hash, không lớn hơn ảnh gốc và **0 khác biệt decoded RGB so với ảnh gốc resize cùng kích thước**. Điều này không có nghĩa0pixel difference khi so hai ảnh khác độ phân giải.

| Viewport | LCP p75 trước → sau (ms) | Full image payload p75 trước → sau (bytes) | Giảm payload | CLS p75 sau |
|---|---:|---:|---:|---:|
| desktop | 172 → 124 | 749624 → 236844 | 68.4% | 0.0452 |
| tablet | 132 → 92 | 749624 → 184946 | 75.3% | 0.0261 |
| mobile390 | 2036 → 2028 | 879700 → 151342 | 82.8% | 0.0000 |
| mobile375 | 3804 → 2052 | 879700 → 151342 | 82.8% | 0.0000 |


Phép đo bổ sung đổi duy nhất web image baseline/FE trên cùng DB100 và API baseline, cùng network/CPU/cache policy như PERF-0, không chạy thêm pytest/build/benchmark đồng thời. Mỗi viewport có5lượt trước và5lượt sau. Chờ danh sách thật và ảnh trong viewport hoàn tất trước khi lấy LCP/CLS; sau đó cuộn và decode toàn bộ ảnh theo cùng trình tự để đo payload đầy đủ. p75 dùng nearest-rank. Raw/manifest tại [evidence/fe-image](evidence/fe-image/manifest.json).

Lượt khảo sát đầu (`browser-100.json`,56navigation) và so sánh sơ bộ `fe-comparison.json` được giữ nguyên. Lazy loading khiến một số lượt chưa tải cùng tập ảnh, nên **không dùng cột first-navigation bytes của lượt đó để chứng minh tỷ lệ giảm payload toàn trang**. Một số số đo LCP sơ bộ tăng và vẫn có trong evidence. Bảng chính dùng protocol bổ sung với điều kiện chờ/cuộn giống nhau; không thay timeout để đạt kết quả.

Payload ảnh mobile giảm82,8%, vượt mục tiêu thử50%. Hai mobile có LCP p75 lab dưới2,5s; chưa đủ dữ liệu chứng nhận field CWV/INP hoặc hiệu năng mọi trang. Header ảnh hash trả `public, max-age=31536000, immutable`; JPEG private control vẫn download200/no-store, actor ngoài phạm vi404. Không có JS exception/overflow trong56navigation;4optional-source404 ở incident DEMO cũ vẫn được ghi raw như baseline.

Regression UI01–09 ở4viewport trên bản FE+API kết hợp đã hoàn tất; xem kết quả bên dưới. CI riêng FE đã đạt. Chưa merge/deploy production.

### Bổ sung trong quá trình regression

Các suite trước DATA20 còn dùng placeholder thông báo và mock `/documents`/`my/reading` tách rời. Đã đổi test để kiểm feed thông báo thật, số chưa đọc và contract `/library` có reading metadata nguyên tử; kiểm tra loading/error vẫn buộc bộ lọc đọc bị vô hiệu khi chưa có dữ liệu xác minh. Case ACL tự tạo tài liệu DEPARTMENT qua workflow HR/ClamAV, không giả định seed mặc định luôn có tập con khác nhau giữa admin và employee. Assertion tablet đăng nhập theo breakpoint760px; cookie `Secure` vẫn phải true trên HTTPS. Không tăng timeout.

Regression tìm thấy lỗi nhãn empty state đã có sau server pagination: `summary.total` của truy vấn tìm kiếm rỗng bằng0 khiến UI báo “chưa có tài liệu được quyền xem”. Bổ sung điều kiện có bộ lọc để hiển thị “không tìm thấy kết quả phù hợp”; chỉ đổi điều kiện render, không đổi query/ACL/API. Đây là sửa nhỏ ngoài phần ảnh, được ghi rõ để review. Số đo ảnh/Dashboard đã hoàn tất trước sửa nhãn; nhánh hiển thị tài liệu rỗng không tham gia các phép đo Knowledge/Dashboard đó. Image FE1 được giữ nguyên để tái lập; FE2 phục vụ regression có thêm sửa nhãn này.

Lượt UI đầu trên HTTP fail4cookie-Secure checks và1tablet-layout assumption; sau chuyển HTTPS và cập nhật assertion, login12/12pass. Dashboard suite trước cập nhật fail4case do chờ placeholder thông báo; sau sửa test theo chức năng đã có,16/16pass. Các trial summaries được giữ để không biến thất bại thành pass giả. NodeTLS xác minh CAchain/hostname với `rejectUnauthorized=true`, TLS1.3/readiness200; Chromium chỉ dùng local-CA exception trong lab như CI staging. Windowscurl gặp trạng thái revocation không xác định với CAprivate; không dùng `-k` để vượt xác minh.


## Kiểm tra kết hợp hoàn tất — 03/12/2026

Bản FE2 + API B1 qua HTTPS local đạt **168/168 browser tests, 0 fail, 0 skip**, gồm 10 suite trên 1440×900, 768×1024, 390×844 và 375×812: login12, Dashboard16, thư viện tài liệu16, chi tiết tài liệu16, Kho tri thức20, chi tiết bài16, chi tiết sự cố16, tạo bài24, khóa học16, phê duyệt16. Đây là functional regression, không phải phép đo tải đồng thời hoặc chứng nhận thiết bị thật. [Kết quả từng suite](evidence/fe-image/ui-final-summary.json), [kiểm tra TLS](evidence/fe-image/ui-tls-verification.json). Timeout suite giữ nguyên, không retry để che lỗi.

Các lần chạy trung gian thất bại được giữ dưới dạng summary: cookie Secure cần HTTPS, breakpoint tablet, placeholder thông báo, mock library contract và nhãn lịch sử/hồ sơ nguồn/tái diễn cũ. Suite Kho tri thức tạo đủ dữ liệu để thực thi phân trang thay vì skip; thẻ/thiết bị kiểm tra label exact để tránh trùng aria parent. Hồ sơ sự cố dùng fixture DEMO legacy riêng trên DB mới, 3 JPEG + 1 PDF qua scanner thật; thử nháp/ngoài bộ phận/admin kỹ thuật/không đăng nhập vẫn bị chặn. Không biến hồ sơ legacy chưa liên kết thành giải pháp được xác minh.

Chín suite dùng DB UI riêng; suite sự cố dùng DB incident riêng sau khi chín suite hoàn tất. Hai DB benchmark PERF-0/PERF-1 giữ nguyên; không dùng benchmark database cho các thao tác sửa/duyệt của UI. Các trial summary không chứng minh tính năng lỗi ở production: đó là kết quả ở lab trước khi chuẩn hóa transport, fixture và assertion theo contract hiện hành. Không công bố raw Playwright steps có thể chứa thông tin đăng nhập.
