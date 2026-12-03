# FE-IMAGE — responsive public illustrations

PO đã cho phép triển khai gói đề xuất đầu sau Gate PERF-0. Hạng mục này chỉ thay cách tải sáu ảnh DEMO public trên Dashboard và Kho tri thức; không đổi workflow, ACL hoặc private attachments. PR độc lập với DATA20-B1a và B3.

## Thay đổi

- Tạo sẵn các biến thể lossless WebP ở96/192/384px và giữ ảnh gốc cho kích thước lớn. Bỏ biến thể nếu nặng hơn ảnh gốc. Không thêm bước nén mất dữ liệu; resize vẫn thay đổi độ phân giải, vì vậy cần kiểm tra hình ảnh tại kích thước hiển thị.
- Loader chỉ nhận sáu đường dẫn có trong manifest cố định, không proxy URL người dùng và không đọc file có xác thực. Next Image tạo srcset; sizes phân biệt list/grid/mobile, hero ẩn ở mobile chỉ yêu cầu biến thể nhỏ.
- URL biến thể có hash nội dung; chỉ thư mục public responsive được cache immutable. Private downloads tiếp tục giữ auth/no-store. Không bật shared cache cho API.
- Không xóa ảnh gốc; rollback bằng revert các tham chiếu loader và cấu hình riêng. Generator chạy bằng `node starter/apps/web/scripts/generate-public-illustrations.mjs` từ root, dùng Sharp đang khóa trong package-lock của Next.

## Kiểm chứng và ngưỡng

Baseline đo tại `a7ae769`: knowledge first load desktop có879.700 encoded bytes ảnh; mobile375 LCP p75 lab3.808ms. Đây là số trước, không tự coi asset resize là chứng minh latency đạt mục tiêu.

Chạy typecheck, ESLint, production build và CI regression bắt buộc; kiểm tra hash/byte cap và decoded pixels so với ảnh gốc được resize cùng kích thước. So sánh browser trên cùng fixture100,4viewport,5knowledge samples/viewport, cold HTTP cache, network/CPU giống PERF-0. Kiểm tra list/grid, ảnh load thành công, layout, alt, keyboard và private file cache boundary. Số đo after và kết quả CI sẽ ghi trong phần nghiệm thu sau khi hoàn tất; không tăng timeout để làm test pass.

Mục tiêu thử: giảm≥50% image transfer mobile mà giữ bố cục và chất lượng hiển thị, lab LCP mobile p75≤2,5s; nếu không đạt phải báo miss. Field CWV/INP chưa có RUM nên không chứng nhận từ lab.
