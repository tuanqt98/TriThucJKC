# Hình ảnh giao diện theo mùa

Hai ảnh được tạo bằng công cụ ImageGen tích hợp và xuất WebP ở hai kích thước để dùng trên trang chủ. Mỗi chủ đề tải một ảnh phù hợp với chiều rộng màn hình.

| Chủ đề | Máy tính | Điện thoại |
|---|---|---|
| Giáng sinh | `starter/apps/web/public/images/seasonal/christmas.webp` | `starter/apps/web/public/images/seasonal/christmas-mobile.webp` |
| Tết Nguyên Đán | `starter/apps/web/public/images/seasonal/tet.webp` | `starter/apps/web/public/images/seasonal/tet-mobile.webp` |

## Prompt Giáng sinh

> Wide 3:2 landscape raster hero background for a Vietnamese printing-company intranet, premium editorial studio photograph of a Christmas still life. Make right two thirds the composition: spruce boughs, warm mini lights, red paper wrapped gifts, touches of champagne gold foil and textured paper ornaments, a light flurry of snow against deep forest green velvet. Left third is completely calm, dark desaturated forest green background for overlaying readable cream-colored HTML text. Right side visually rich and crisp with soft bokeh at edges and warm practical lighting. Keep strongest objects inside right middle area to tolerate 2.8:1 desktop center crop and mobile cropping. Natural materials, elegant restrained colors. No text, no logos, no watermark.

## Prompt Tết Nguyên Đán

> Wide 3:2 landscape raster hero background for a Vietnamese printing-company intranet, premium editorial studio photograph for Vietnamese Tết Nguyên Đán. Make right two thirds the composition: organically blossoming vivid yellow hoa mai branches, tactile crimson Vietnamese red envelopes without letters, subtle champagne gold foil details and one soft glowing red lantern at right, rich burgundy silk backdrop. Left third is completely calm dark burgundy background for overlaying readable cream-colored HTML text. Keep strongest objects inside right middle area to tolerate 2.8:1 desktop center crop and mobile cropping. Cinematic soft light with warmth and crisp natural materials, elegant and contemporary. No lettering, no logos, no watermark.

## Lịch tự động

Giáng sinh hiển thị từ ngày 1 đến 26 tháng 12. Chủ đề Tết hiển thị trong 7 ngày trước và 7 ngày sau mùng 1 Tết, tính theo giờ Việt Nam. Lịch Tết đã thiết lập cho các năm 2026–2029 trong `starter/apps/web/components/seasonal-theme.ts`. [Ngày mùng 1 Tết theo âm lịch Việt Nam](https://www.aamlich.com/ngay-le/tet-nguyen-dan/)
