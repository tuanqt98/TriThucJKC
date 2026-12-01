# Chuỗi sự cố, hướng dẫn và báo cáo quản lý

Ưu tiên 4–5, migration `012`–`013`, ngày 01/12/2026.

## Từ kinh nghiệm xử lý thành hướng dẫn

1. Trong `/incidents/manage`, ghi nhận hồ sơ và đề xuất giải pháp có nguyên nhân giả thuyết, bước xử lý, kết quả.
2. Trưởng bộ phận đúng phạm vi xác minh, khác người ghi nhận và người đề xuất. Hồ sơ/giải pháp đã xác minh không bị sửa lại.
3. Người ghi nhận, người đề xuất hoặc trưởng bộ phận cùng bộ phận hồ sơ chọn **Tạo bản nháp hướng dẫn từ giải pháp**. Chỉ giải pháp VERIFIED với revision hiện tại được chuyển đổi.
4. Hệ thống tổng hợp hiện tượng, điều kiện, nguyên nhân đã xác minh, bước xử lý và kết quả thành bản nháp `INCIDENT_GUIDE` phạm vi DEPARTMENT. Tác giả rà soát nội dung/an toàn, thêm ảnh nếu cần, lưu rồi gửi duyệt ở `/workspace`.
5. Trưởng bộ phận khác tác giả phê duyệt như tri thức chuyên môn. Hướng dẫn mới xuất hiện ở `/incidents` sau khi duyệt; xác minh giải pháp không tự ban hành hướng dẫn.
6. Trang hướng dẫn có khung **Nguồn hồ sơ & xác minh**: liên kết hồ sơ gốc, người/thời điểm xác minh, số lần tái diễn. Mở hồ sơ để xem hoặc ghi nhận tái diễn. Từ hồ sơ có thể mở lại hướng dẫn/bản biên soạn.

Một giải pháp chỉ tạo một hướng dẫn; bấm lại bởi cùng tác giả trả về bản đã có. Tạo đồng thời được khóa ở hồ sơ/giải pháp và ràng buộc unique. Muốn sửa hướng dẫn đã duyệt, tạo phiên bản mới; nguồn giải pháp vẫn bất biến. Không sao chép ảnh hoặc tệp riêng tư từ một tài nguyên khác.

Liên kết chỉ hiển thị khi được quyền xem cả hồ sơ và phiên bản hướng dẫn tương ứng. Các hướng dẫn cũ không có liên kết vẫn dùng được và hiện chưa có nguồn được quyền xem. Không tự gán nguồn hay xác minh cho dữ liệu DEMO cũ.

API: `POST /api/v1/workspace/incidents/guides`, `GET /workspace/incidents/{id}/guides`, `GET /incident-guides/{id}/source`. Tạo cần CSRF, incident/solution revision; người ngoài phạm vi nhận 404. Audit `INCIDENT_GUIDE_DRAFTED` giữ incident/solution ID. Bảng `incident_guide_links` lưu giải pháp, nội dung, phiên bản ban đầu và tác giả; không có quyền ghi trực tiếp cho runtime.

## Báo cáo theo phạm vi

Mở `/reports` từ menu **Báo cáo quản lý**. Chỉ DEPARTMENT_HEAD có scope hoặc HR được truy cập; TECH_ADMIN không mặc nhiên có quyền xem/xuất báo cáo. API và các hàm DB đều kiểm tra quyền, kể cả khi sửa URL/bộ phận lọc.

| Nhóm | Dữ liệu và cách tính |
|---|---|
| Đọc tài liệu | Nhân viên, tài liệu/phiên bản hiện hành, ngày giao/hạn, xác nhận đúng phiên bản; Đã đọc, Chưa đọc, Quá hạn, Sắp hiệu lực. Lọc theo ngày giao. Không đổi hay gộp ACK lịch sử. |
| Học & thi | Khóa/phiên bản, bài đã học/tổng bài, lần thi đã nộp, điểm cao nhất/gần nhất, điểm đạt và lượt tối đa, hạn/hoàn thành. Trạng thái theo nghiệp vụ LMS. Lọc theo ngày giao; không xuất đáp án hay câu trả lời. |
| Chờ phê duyệt | Tài liệu, tri thức, hướng dẫn và khóa học; người gửi/người duyệt, trạng thái, thời điểm gửi/quyết định, số giờ chờ. Giờ chờ dừng ở quyết định; đang chờ tính tới thời điểm xem. |
| Sự cố tái diễn | Sự cố trong kỳ hoặc có tái diễn trong kỳ; số tái diễn trong kỳ/toàn bộ, lần gần nhất, số giải pháp xác minh và hướng dẫn đã duyệt. Không đếm lần sự cố ban đầu là một lần tái diễn. |

Phạm vi xem vẫn theo ACL nguồn: đọc chỉ tài liệu được quyền xem và nhân viên thuộc scope; học/thi cần quản lý cả bộ phận sở hữu khóa lẫn bộ phận người học; phê duyệt tài liệu theo HR, tri thức/hướng dẫn/khóa học theo trưởng bộ phận; sự cố cần quyền xem hồ sơ và phạm vi quản lý. HR không được tự vượt quyền đào tạo/chuyên môn. Không lộ tên hoặc tổng đếm tài liệu RESTRICTED qua báo cáo.

Bộ lọc: bộ phận được cấp, từ ngày/đến hết ngày (giờ Việt Nam), trạng thái, tiêu đề/nhân viên/bộ phận. Mặc định 30 ngày, tối đa 366 ngày mỗi lần. Bảng phân trang 25 dòng; thống kê đếm toàn bộ kết quả sau lọc. Ngày lọc áp dụng theo định nghĩa từng nhóm, không phải ngày hết hạn. Thiếu dữ liệu hiện dấu gạch ngang.

Migration `013` ghi thời điểm gửi duyệt cho khóa học mới. Khóa học cũ thiếu mốc gửi vẫn được liệt kê để không mất điểm tồn đọng, có ngày/giờ chờ trống; không suy diễn từ ngày tạo/duyệt.

## Xuất Excel

Nút **Xuất Excel (.xlsx)** xuất toàn bộ kết quả khớp bộ lọc, không giới hạn ở trang đang xem. Máy chủ lấy snapshot mới tại thời điểm xuất, kiểm tra lại scope và ACL, ghi audit `MANAGEMENT_REPORT_EXPORTED`. Dữ liệu có thể khác bảng nếu có thay đổi giữa hai thời điểm; bảng/file đều ghi thời điểm tạo.

File OOXML có sheet `Bao cao` và `Thong tin` (bộ lọc, người xuất, ngày giờ Việt Nam, số dòng, cách tính). Điểm/số lượng là ô số; chuỗi người dùng luôn là inline string, không biến thành công thức Excel. File trả `no-store`, không có URL public hay ghi file báo cáo trên máy chủ.

Tối đa 10.000 dòng mỗi lần xuất; vượt giới hạn trả 413 và hướng dẫn thu hẹp bộ lọc, không cắt dữ liệu âm thầm. Chưa có báo cáo định kỳ, gửi email hay so sánh xu hướng giữa nhiều kỳ.

API: `GET /api/v1/reports/catalog`, `GET /reports/{reading|training|approvals|incidents}`, `GET /reports/{kind}/export`. Dữ liệu và tổng đếm của từng lần tra cứu được lấy trong cùng câu SQL.

## Vận hành

Sao lưu DB và private files, dừng ghi, nâng cấp tới head `013`, provision runtime rồi chạy image API/web mới. Không cấp thêm HR/TECH_ADMIN cho tài khoản thật. Readiness yêu cầu `013`; xem [runbook](STAGING_RUNBOOK.md).

Rollback `013` bỏ mốc gửi duyệt mới; rollback `012` bỏ liên kết nguồn và chức năng biên soạn hướng dẫn, nhưng giữ nội dung/phiên bản và audit đã tạo. Nếu cần giữ trọn nguồn gốc, ưu tiên restore backup và image tương ứng vào project/volume rỗng. Không downgrade dữ liệu cần lưu khi chưa có kế hoạch khôi phục.

Kiểm thử: nguồn bất biến, chưa xác minh không tạo được hướng dẫn, idempotency/revision, không tự duyệt, quyền khác bộ phận, điểm thi thật, thời gian chờ mới, tái diễn không đếm trùng, tổng/phân trang/Excel cùng bộ lọc, dữ liệu RESTRICTED không lộ và chuỗi Excel không thành công thức. Playwright chạy chuỗi hoàn chỉnh và báo cáo/xuất file trên desktop/mobile.
