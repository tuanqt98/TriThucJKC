# Giao diện bảng thông báo

Tham chiếu: ảnh người dùng gửi ngày 01/12/2026. Bảng rộng tối đa 512 px, nền trắng, góc bo và đổ bóng; mũi trỏ theo vị trí chuông trên desktop. Phần đầu có chuông nét xanh, nhãn số chưa đọc nền hồng, họa tiết giấy in và dải màu đỏ/xanh. Mỗi dòng có biểu tượng theo loại việc, tiêu đề, mô tả, thời gian Việt Nam, trạng thái và các hành động riêng. Dòng chưa đọc có chấm xanh, màu nền nhẹ và vạch xanh khi hover/focus. Màn hình nhỏ giới hạn theo viewport, cuộn danh sách và xuống dòng hành động.

UI dùng HTML/CSS và SVG từ hệ icon của dự án; không dùng ảnh mẫu làm giao diện. Asset nền trang trí: `starter/apps/web/public/images/notification-header.webp` (1080 × 360, khoảng 9 KB), được tạo bằng built-in image_gen rồi tối ưu định dạng WebP. Asset không chứa nội dung chức năng hoặc dữ liệu nhân viên.

Prompt đã sử dụng:

> Create a decorative photorealistic website header background asset, landscape 3:1 aspect ratio. Pure white fading into extremely pale icy blue background. On the far right only, a small neat stack of white offset-printing paper in perspective, top sheet with tiny cyan magenta yellow black color swatches, soft delicate shadow, high-key studio product photography. Left two thirds entirely empty near-white negative space for HTML text overlay. Very restrained, professional internal print-company knowledge portal. No text, no letters, no logos, no UI, no icons, no border. Keep paper inside the rightmost third, subtly cropped at right. No red ribbons (these will be CSS).
