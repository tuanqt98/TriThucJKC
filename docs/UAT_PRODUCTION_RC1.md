# Biên bản nghiệm thu RC1 — Bộ phận Sản xuất

Ngày chuẩn bị: **02/12/2026**. Bộ phận thử đầu tiên: **Sản xuất** (chủ hệ thống đã chọn). Phiên bản dự kiến: **v0.5.0-rc.1**, schema **016**.

**Trạng thái: CHƯA NGHIỆM THU THỰC ĐỊA.** Đây là biên bản và kịch bản sẵn để thực hiện; không phải chữ ký nghiệm thu. Các kết quả CI được lưu riêng trong gói release.

## Thông tin thực hiện

| Mục | Ghi nhận |
|---|---|
| Người phụ trách nghiệp vụ Sản xuất | Chờ xác nhận tên trưởng bộ phận/người được ủy quyền |
| Người phụ trách IT | Chờ xác nhận |
| Nhân viên tham gia | Đề xuất 3–5 người ở các công đoạn đang dùng; chưa chốt danh sách |
| Ngày và thời gian thực hiện | Chờ thống nhất |
| URL/mạng nội bộ/VPN | Chờ IT xác nhận; không coi HTTP localhost là nghiệm thu mạng xưởng |
| SHA/tag, API/web image ID | Chép từ manifest của đúng bản đang thử |
| Thiết bị thực tế | Ghi điện thoại/OS/browser, máy dùng chung và mạng sử dụng |
| Bộ dữ liệu | DEMO được duyệt cho thử nghiệm; danh mục máy/công đoạn được nghiệp vụ đối chiếu |
| Nơi lưu bằng chứng | Ghi thư mục hạn chế truy cập/mã bằng chứng, không ghi mật khẩu/cookie |

## Tài khoản theo vai trò

Chuẩn bị tài khoản thử riêng cho nhân viên Sản xuất, trưởng bộ phận Sản xuất, HR được cấp phạm vi, tài khoản khác bộ phận, TECH_ADMIN thuần và SUPER_ADMIN. Không chia sẻ tài khoản admin cho người học. `admin` local hiện có SUPER_ADMIN, nên không dùng chính tài khoản này để chứng minh TECH_ADMIN bị giới hạn nội dung.

## Kịch bản thực địa

Ghi **Đạt/Không đạt**, người thử và mã bằng chứng vào từng dòng. Tài liệu/sự cố DEMO không được dùng làm hướng dẫn vận hành máy chính thức.

| Mã | Người thực hiện | Thao tác và kết quả cần thấy | Kết quả / bằng chứng |
|---|---|---|---|
| SX-01 | Nhân viên + IT | Đăng nhập trên điện thoại xưởng và máy dùng chung; hiển thị đúng vai trò, đăng xuất rồi người sau không xem được phiên cũ | Chưa thực hiện |
| SX-02 | Tác giả + HR | Soạn nội quy, gửi duyệt, yêu cầu sửa, tạo bản sửa, ban hành; xem lại bản cũ, thứ tự mục và ảnh không đổi | Chưa thực hiện |
| SX-03 | Trưởng bộ phận + nhân viên | Giao đọc đúng người/bộ phận và hạn; thông báo mở đúng nhiệm vụ; ACK đúng phiên bản; phiên bản mới yêu cầu xác nhận riêng | Chưa thực hiện |
| SX-04 | Nhân viên Sản xuất | Tìm có/không dấu; lọc máy, thẻ, công đoạn; đổi trang rồi mở đúng bài. Không thấy nội dung bị hạn chế của bộ phận khác | Chưa thực hiện |
| SX-05 | Tác giả + trưởng bộ phận | Gửi bài tri thức, yêu cầu sửa/từ chối có lý do, gửi lại và duyệt; tác giả không tự duyệt | Chưa thực hiện |
| SX-06 | Người báo + người xác minh | Lập sự cố và phương án, xác minh bởi người đúng quyền, tạo hướng dẫn, duyệt rồi tìm trong thư viện; ghi nhận tái diễn | Chưa thực hiện |
| SX-07 | Tác giả đào tạo + trưởng bộ phận | Thêm ảnh/PDF/video, thời lượng, ban hành và giao học; tạo phiên bản mới vẫn giữ học liệu/tiến độ của bản cũ | Chưa thực hiện |
| SX-08 | Người học | Trước lịch mở chưa xem học liệu/thi; sau lịch học đủ bài, thi trượt/đạt theo điểm server; chứng nhận chỉ xuất khi đủ điều kiện, in PDF đọc được | Chưa thực hiện |
| SX-09 | Trưởng bộ phận | Xem báo cáo đọc/chưa đọc/quá hạn, học/thi, chờ duyệt và tái diễn; lọc đúng phạm vi, đối chiếu Excel với màn hình | Chưa thực hiện |
| SX-10 | IT + SUPER_ADMIN | Xem/quản lý mọi module và dữ liệu theo quyền tối cao; tài khoản thường/TECH_ADMIN thuần không có quyền này; lịch sử đã ban hành không sửa trực tiếp | Chưa thực hiện |
| SX-11 | IT + nhân viên | Mạng chậm hoặc tạm mất kết nối: thông báo đang tải/lỗi rõ, thử lại được; không báo nhầm thiếu phạm vi, không giao trùng/ghi nhận hai lần | Chưa thực hiện |
| SX-12 | IT | HTTPS hợp lệ trên thiết bị thật, DNS/VPN/firewall đúng phạm vi; chỉ proxy được công bố theo cấu hình đã duyệt | Chưa thực hiện |
| SX-13 | IT | Sao lưu DB + files tới nơi độc lập, restore thử, ghi thời gian phục hồi và mức mất dữ liệu; có người theo dõi cảnh báo | Chưa thực hiện |

## Lỗi và cách xử lý

| Mã lỗi | Ca liên quan / bước tái hiện | Mức độ | Người xử lý | Hạn dự kiến | Kiểm tra lại / bằng chứng |
|---|---|---|---|---|---|
| Chưa ghi nhận lỗi thực địa | — | — | — | — | — |

Chặn nghiệm thu nếu sai quyền, lộ tệp/nội dung, mất lịch sử, chấm sai điểm, ghi trùng nghiệp vụ hoặc luồng chính không thực hiện được. Lỗi trình bày nhỏ cần ghi nhận người phụ trách và hạn sửa, không tự đánh dấu đạt.

## Kết luận và xác nhận

| Nội dung | Xác nhận |
|---|---|
| Các ca nghiệp vụ Sản xuất đã thực hiện và bằng chứng đủ | Chờ trưởng bộ phận xác nhận |
| Môi trường thực tế, mạng, thiết bị, backup/restore | Chờ IT xác nhận |
| Lỗi còn tồn đọng và chấp thuận ngoại lệ | Chưa có xác nhận |
| Quyết định cho dùng thử tại Sản xuất | Chưa chốt |
| Quyết định production | Chưa chốt; không suy ra từ CI hoặc bản RC |
| Người xác nhận / vai trò / ngày | Để trống tới khi người có thẩm quyền thực hiện |

Các yêu cầu hạ tầng và sign-off đầy đủ giữ tại [UAT thực địa](UAT_SPRINT1_FIELD.md). Bản chốt kỹ thuật và giới hạn tính năng: [release RC1](releases/v0.5.0-rc.1.md).
