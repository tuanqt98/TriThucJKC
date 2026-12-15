export type GuideSection = {
  id: string;
  title: string;
  audience: string;
  href?: string;
  intro: string;
  steps: string[];
  notes: string[];
};

export const guideSections: GuideSection[] = [
  {
    id: "bat-dau",
    title: "1. Đăng nhập và tài khoản",
    audience: "Tất cả người dùng",
    href: "/account",
    intro:
      "Sử dụng tài khoản JKC được cấp riêng. Tài khoản và mật khẩu không được lấy từ Odoo.",
    steps: [
      "Đăng nhập bằng tên đăng nhập và mật khẩu được cấp. Nếu hệ thống yêu cầu đổi mật khẩu, vào Tài khoản & bảo mật và hoàn tất trước khi sử dụng các phân hệ.",
      "Mở Tài khoản & bảo mật để đổi mật khẩu hoặc đăng xuất. Trên điện thoại, chọn Tài khoản ở thanh điều hướng dưới cùng.",
      "Khi quên mật khẩu, liên hệ người phụ trách hệ thống để nhận mã đặt lại qua kênh riêng, sau đó dùng trang đặt lại mật khẩu. Mã có thời hạn và chỉ dùng một lần.",
      "Đăng xuất sau khi sử dụng máy chung. Không gửi mật khẩu, mã đặt lại hoặc ảnh chứa thông tin đăng nhập vào bài viết.",
    ],
    notes: [
      "Mất phiên đăng nhập: đăng nhập lại rồi mở lại công việc. Thay đổi chưa lưu có thể mất; hãy lưu nháp trước khi rời trang.",
    ],
  },
  {
    id: "vai-tro",
    title: "2. Vai trò và phạm vi truy cập",
    audience: "Tất cả người dùng",
    intro:
      "Menu và dữ liệu phụ thuộc vai trò, bộ phận và phạm vi được cấp. Thấy đường dẫn không đồng nghĩa có quyền thực hiện mọi thao tác.",
    steps: [
      "Nhân viên: tra cứu nội dung được phép xem, đọc tài liệu được giao, học khóa được giao và chia sẻ kinh nghiệm theo quyền của mình.",
      "Trưởng bộ phận: duyệt tri thức và khóa học, xác minh sự cố, giao việc và xem báo cáo trong phạm vi bộ phận được phân công.",
      "Nhân sự (HR): duyệt/ban hành nội quy và quản lý công việc liên quan theo phạm vi được cấp. Vai trò này không mặc nhiên cấp quyền duyệt mọi nội dung chuyên môn.",
      "Quản trị kỹ thuật (TECH_ADMIN): quản trị tài khoản, phòng ban, thẻ và thiết bị; không mặc nhiên được đọc nội dung bí mật hoặc duyệt chuyên môn.",
      "Quản trị tối cao (SUPER_ADMIN): vai trò được cấp riêng, có quyền rộng trên các phân hệ và dữ liệu. Không dùng tài khoản này cho công việc đọc/học thông thường.",
    ],
    notes: [
      "Người soạn không tự duyệt nội dung của mình. Nếu thiếu menu hoặc không thấy tài liệu cần dùng, liên hệ người phụ trách để kiểm tra phạm vi; không mượn tài khoản người khác.",
    ],
  },
  {
    id: "trang-chu",
    title: "3. Trang chủ và tra cứu nhanh",
    audience: "Tất cả người dùng",
    href: "/",
    intro:
      "Bắt đầu từ trang chủ để vào các thư viện, tìm kinh nghiệm hoặc tiếp tục công việc được giao.",
    steps: [
      "Nhập hiện tượng, tên quy trình hoặc từ khóa vào ô tìm kiếm để tra trong kho tri thức.",
      "Chọn công đoạn phù hợp: thiết kế/chế bản, offset, kỹ thuật số, flexo/bao bì hoặc gia công sau in.",
      "Mở Nội quy, Kho tri thức, Sự cố hoặc Đào tạo theo công việc cần làm; xem chuông để biết nhiệm vụ mới.",
      "Trên điện thoại, bấm nút mở menu ở góc trên để vào các phân hệ không có trên thanh điều hướng dưới cùng, bao gồm Hướng dẫn sử dụng.",
    ],
    notes: [
      "Kết quả tìm kiếm chỉ gồm nội dung trong quyền của bạn. Không có kết quả không có nghĩa công ty chưa có tài liệu đó.",
    ],
  },
  {
    id: "noi-quy",
    title: "4. Nội quy và xác nhận đã đọc",
    audience: "Người đọc tài liệu",
    href: "/documents",
    intro:
      "Tra cứu nội quy, quy trình, an toàn và biểu mẫu đã ban hành; xác nhận đọc đúng phiên bản được giao.",
    steps: [
      "Vào Nội quy, nhập từ khóa có dấu hoặc không dấu; kết hợp bộ lọc loại tài liệu, hiệu lực, thiết bị hoặc thẻ khi có.",
      "Mở tài liệu, kiểm tra số phiên bản và ngày hiệu lực trước khi đọc; xem các mục, ảnh và tệp đính kèm được phép tải.",
      "Nếu cần đối chiếu thay đổi, xem lịch sử phiên bản. Phân biệt bản cũ với bản hiện hành.",
      "Khi được giao đọc, mở nhiệm vụ từ thông báo hoặc tài liệu, đọc đầy đủ rồi dùng nút xác nhận đã đọc của phiên bản được giao.",
    ],
    notes: [
      "Tải tệp hoặc mở tài liệu chưa được tính là xác nhận đã đọc. Không thấy nút xác nhận có thể do chưa được giao, chưa tới hiệu lực hoặc phiên bản không còn phù hợp.",
      "Phiên bản mới có nhiệm vụ/xác nhận riêng; xác nhận cũ được giữ trong lịch sử, không thay thế việc đọc bản mới.",
    ],
  },
  {
    id: "tri-thuc",
    title: "5. Kho tri thức và chia sẻ kinh nghiệm",
    audience: "Mọi nhân viên: người tra cứu và người viết bài",
    href: "/knowledge/new",
    intro:
      "Tra cứu kinh nghiệm đã được duyệt, hoặc ghi lại cách bạn đã xử lý một vấn đề thực tế để đồng nghiệp ở bộ phận dùng lại. Bài chỉ hiện trong Kho tri thức sau khi trưởng bộ phận duyệt.",
    steps: [
      "Tra cứu trước khi viết: vào Kho tri thức, tìm theo hiện tượng hoặc từ khóa (gõ không dấu cũng được), lọc công đoạn, thiết bị, thẻ. Nếu đã có bài tương tự, bổ sung qua người viết hoặc trưởng bộ phận thay vì viết trùng.",
      "Bấm Chia sẻ kiến thức (hoặc mở /knowledge/new). Biểu mẫu có 3 bước: Nội dung → Đính kèm → Xem trước. Ô Mẫu bài viết tốt bên cạnh nhắc lại các mục cần có.",
      "Thông tin chung: đặt tiêu đề 5–200 ký tự theo hiện tượng để người khác dễ tìm, ví dụ “Hiện tượng … khi … trên máy …”. Chọn công đoạn (bắt buộc khi gửi duyệt). Bộ phận lấy theo tài khoản; phạm vi chia sẻ là trong bộ phận của bạn, sau khi được duyệt.",
      "Thẻ và thiết bị áp dụng: chọn thiết bị và thẻ liên quan. Đây là cách đồng nghiệp lọc ra bài của bạn khi gặp cùng máy, cùng hiện tượng.",
      "Viết nội dung theo 7 mục, mỗi mục tối đa 5.000 ký tự: (1) Mô tả vấn đề / kinh nghiệm (bắt buộc); (2) Điều kiện phát sinh: máy, vật tư, ca, môi trường; (3) Nguyên nhân: tách rõ giả thuyết và điều đã xác minh; (4) Các bước đã kiểm tra; (5) Giải pháp / quy trình thao tác; (6) Kết quả đạt được; (7) Lưu ý an toàn và phạm vi áp dụng.",
      "Bấm Lưu nháp thường xuyên. Bản nháp chưa hiện trong Kho tri thức; có thể lưu khi chưa chọn công đoạn hoặc chưa viết xong và quay lại sau tại Bài viết của tôi (/knowledge/mine).",
      "Đính kèm ảnh hiện tượng, ảnh trước/sau khi xử lý hoặc PDF minh họa: kéo thả hoặc chọn tệp. Bài chưa lưu sẽ được tự lưu nháp trước khi tải tệp; mỗi tệp được quét virus trước khi lưu.",
      "Bấm Xem trước để đọc lại đúng như người khác sẽ thấy, rồi Gửi duyệt. Bài chuyển sang Đang chờ duyệt và không sửa được trong lúc chờ.",
      "Theo dõi trạng thái ở Bài viết của tôi: Bản nháp → Đang chờ duyệt → Đã duyệt, hoặc Cần chỉnh sửa / Bị từ chối kèm lý do của người duyệt.",
      "Khi bài Cần chỉnh sửa, Bị từ chối, hoặc đã duyệt nhưng cần cập nhật: mở bài, bấm Tạo bản sửa mới, sửa theo góp ý rồi gửi duyệt lại. Bản đã duyệt trước đó vẫn được giữ trong lịch sử phiên bản.",
    ],
    notes: [
      "Viết điều bạn đã làm và đã thấy. Thông số máy, tỷ lệ pha, nhiệt độ… phải lấy từ tài liệu kỹ thuật chính thức hoặc ghi rõ là giá trị thực tế của lần đó; không biến kinh nghiệm cá nhân thành thông số vận hành chung.",
      "Một bài một vấn đề. Viết câu ngắn, theo thứ tự thao tác, để người ở xưởng đọc nhanh trên điện thoại.",
      "Không đưa tên khách hàng, số đơn hàng, giá, mật khẩu hay thông tin bí mật vào bài. Che các thông tin đó trên ảnh trước khi đính kèm.",
      "Tệp hỗ trợ PNG, JPEG, PDF, tối đa 10 MB mỗi tệp; tệp lỗi hoặc không qua quét virus sẽ bị từ chối. Chỉ thêm hoặc xóa tệp khi bài đang là bản nháp.",
      "Trưởng bộ phận của bạn là người duyệt; không ai tự duyệt bài của chính mình. Áp dụng hướng dẫn của người khác chỉ khi bài đã được duyệt và phù hợp với máy, vật tư thực tế.",
    ],
  },
  {
    id: "bien-soan",
    title: "6. Biên soạn và quản lý phiên bản",
    audience: "Tác giả, HR và người duyệt",
    href: "/workspace",
    intro:
      "Quản lý bản nháp, vòng duyệt và phiên bản của nội quy, bài tri thức và hướng dẫn sự cố.",
    steps: [
      "Vào Biên soạn / phiên bản, tạo bản nháp đúng loại nội dung hoặc chọn bản đang được phép sửa.",
      "Nhập tiêu đề, nội dung, công đoạn, thiết bị và thẻ phù hợp. Với tài liệu, chọn loại, ngày hiệu lực, ghi chú thay đổi; sắp xếp các mục và ảnh theo nhu cầu.",
      "Chọn phạm vi chia sẻ được phép, lưu nội dung rồi thêm tệp. Chỉ xóa tệp khi bản nháp và quyền của bạn cho phép.",
      "Kiểm tra bản đã lưu rồi gửi duyệt. Nội quy do HR đúng phạm vi xử lý; tri thức/hướng dẫn do trưởng bộ phận đúng phạm vi xử lý.",
      "Theo dõi trạng thái: Bản nháp → Chờ duyệt → Đã ban hành hoặc Yêu cầu chỉnh sửa/Từ chối. Đọc lý do và thực hiện thao tác sửa/tạo bản sửa mà màn hình cung cấp.",
      "Muốn thay đổi nội dung đã ban hành, tạo phiên bản mới, cập nhật ghi chú thay đổi rồi gửi duyệt lại; không sửa trực tiếp lịch sử bản cũ.",
    ],
    notes: [
      "Nếu báo dữ liệu đã thay đổi hoặc xung đột phiên bản, ghi lại phần đang soạn, tải lại bản mới nhất rồi đối chiếu trước khi lưu. Không bấm gửi liên tục.",
    ],
  },
  {
    id: "giao-doc",
    title: "7. Giao và theo dõi đọc nội quy",
    audience: "Người được cấp quyền giao đọc",
    href: "/workspace",
    intro:
      "Giao phiên bản tài liệu cho đúng người/bộ phận và theo dõi việc xác nhận.",
    steps: [
      "Trong Biên soạn / phiên bản, tìm phần Giao và theo dõi đọc nội quy.",
      "Chọn tài liệu đã ban hành, kiểm tra phiên bản; chọn người hoặc bộ phận trong phạm vi và nhập hạn đọc nếu cần.",
      "Kiểm tra đối tượng rồi giao nhiệm vụ. Người nhận nhận thông báo trong website.",
      "Theo dõi Đã đọc, Chưa đọc, Quá hạn; đối chiếu báo cáo khi cần tổng hợp. Với bản mới, giao đúng phiên bản mới thay vì sử dụng xác nhận của bản cũ.",
    ],
    notes: [
      "Danh sách chọn hiện lấy tối đa 100 tài liệu. Nếu không có tài liệu cần giao trong danh sách, liên hệ người phụ trách; thư viện tra cứu có phân trang nhưng form này chưa có tìm kiếm/phân trang đầy đủ.",
    ],
  },
  {
    id: "su-co",
    title: "8. Sự cố, giải pháp và tái diễn",
    audience: "Nhân viên và trưởng bộ phận",
    href: "/incidents/manage",
    intro:
      "Phân biệt thư viện hướng dẫn đã duyệt ở Sự cố với hồ sơ ghi nhận và xác minh ở Hồ sơ / tái diễn.",
    steps: [
      "Cần tra cứu: vào Sự cố, mở hướng dẫn đã duyệt, đọc hiện tượng/điều kiện và nguồn hồ sơ nếu được cấp quyền.",
      "Cần ghi nhận: vào Hồ sơ / tái diễn, tạo hồ sơ với hiện tượng, công đoạn/máy, mức độ, thời điểm và điều kiện quan sát được. Không ghi giả thuyết như nguyên nhân đã xác minh.",
      "Thêm phương án với nguyên nhân giả thuyết, các bước đã thực hiện và kết quả. Trưởng bộ phận đúng phạm vi kiểm tra và xác minh; người ghi nhận/người đề xuất không tự xác minh phương án của mình.",
      "Từ giải pháp đã xác minh, dùng Tạo bản nháp hướng dẫn từ giải pháp; rà soát bản nháp trong Biên soạn / phiên bản, bổ sung nội dung cần thiết rồi gửi duyệt.",
      "Khi sự cố xảy ra lại, mở hồ sơ gốc và ghi nhận tái diễn với thời điểm, ghi chú và kết quả, thay vì tạo bản trùng cho cùng hồ sơ.",
    ],
    notes: [
      "Xác minh giải pháp chưa phải ban hành hướng dẫn. Dữ liệu DEMO và thông số trong ảnh mẫu không phải chỉ dẫn vận hành chính thức. Gặp tình huống nguy hiểm, làm theo quy trình an toàn đã được JKC ban hành và báo người phụ trách.",
    ],
  },
  {
    id: "hoc-tap",
    title: "9. Học tập, kiểm tra và chứng nhận",
    audience: "Người học",
    href: "/learning",
    intro:
      "Học khóa được giao, hoàn thành bài học và làm kiểm tra theo điều kiện của từng phiên bản khóa.",
    steps: [
      "Vào Đào tạo, xem khóa được giao, lịch mở học, hạn hoàn thành và trạng thái.",
      "Mở khóa khi tới lịch, học lần lượt các bài; xem ảnh/video hoặc tải PDF khi có. Đánh dấu hoàn thành bài sau khi đã học.",
      "Đọc ngưỡng điểm đạt và số lần được thi, trả lời đầy đủ câu hỏi rồi nộp. Điểm do hệ thống chấm; xem kết quả và lịch sử lần thi.",
      "Nếu chưa đạt và còn lượt, ôn lại rồi thi tiếp. Khi hết lượt hoặc gặp vướng mắc, liên hệ người quản lý đào tạo.",
      "Khi đã học đủ và thi đạt, dùng Nhận chứng nhận hoàn thành nếu đủ điều kiện, sau đó chọn In / Lưu PDF trên trang chứng nhận.",
    ],
    notes: [
      "Trước lịch mở, nội dung học/thi bị khóa. Chứng nhận chỉ dùng nội bộ. Thời lượng bài là ước tính, không phải thời gian xem thực tế; lịch sử gắn với phiên bản khóa được giao.",
    ],
  },
  {
    id: "quan-ly-dao-tao",
    title: "10. Quản lý đào tạo",
    audience: "Tác giả khóa học và trưởng bộ phận",
    href: "/learning/manage",
    intro:
      "Soạn khóa học, duyệt phiên bản, giao người học và theo dõi tiến độ trong phạm vi được cấp.",
    steps: [
      "Vào Quản lý đào tạo, tạo/chọn bản nháp; nhập tiêu đề, bài học, thứ tự và thời lượng dự kiến.",
      "Dán đường dẫn vào ô Link YouTube của bài học rồi lưu để người học phát ngay trong JKC. Với tệp ảnh, PDF hoặc video, lưu khóa trước khi tải tệp lên. Soạn câu hỏi, lựa chọn, đáp án, điểm đạt và số lượt theo yêu cầu đào tạo.",
      "Gửi duyệt; người duyệt đúng phạm vi, khác tác giả, kiểm tra nội dung và cấu hình bài thi trước khi phê duyệt.",
      "Chọn phiên bản được duyệt, giao người/bộ phận, nhập Mở học từ và Hạn hoàn thành. Không đặt ngày mở sau hạn.",
      "Theo dõi tiến độ và kết quả theo bộ lọc. Khi cần sửa khóa đã ban hành, tạo phiên bản mới để giữ nguyên học liệu, kết quả và lịch sử cũ.",
    ],
    notes: [
      "Video YouTube cần cho phép nhúng và thiết bị học cần kết nối được với YouTube. Quyền giao khóa trong JKC chỉ giới hạn bài học trên JKC. Tệp ảnh/PDF tối đa 10 MiB, tệp MP4/WebM tối đa 50 MiB. Giao lại cùng người và phiên bản sẽ giữ lịch và tiến độ đã có.",
    ],
  },
  {
    id: "phe-duyet",
    title: "11. Phê duyệt nội dung",
    audience: "Trưởng bộ phận và HR đúng phạm vi",
    href: "/workspace",
    intro:
      "Hàng đợi Phê duyệt hỗ trợ người có quyền; có thể xử lý nội dung trong Biên soạn / phiên bản và khóa học trong Quản lý đào tạo.",
    steps: [
      "Mở yêu cầu từ thông báo, hàng đợi Phê duyệt hoặc màn hình quản lý tương ứng.",
      "Kiểm tra tác giả, loại nội dung, bộ phận, phạm vi chia sẻ, phiên bản, tệp và tính chính xác của nội dung.",
      "Chọn phê duyệt nếu đủ điều kiện; dùng yêu cầu chỉnh sửa hoặc từ chối và ghi rõ lý do để tác giả xử lý.",
      "Nếu yêu cầu đã được người khác xử lý hoặc phiên bản thay đổi, tải lại và kiểm tra trạng thái trước khi tiếp tục.",
    ],
    notes: [
      "HR xử lý nội quy theo quyền được cấp; trưởng bộ phận xử lý chuyên môn trong scope. Không tự duyệt. Phê duyệt nội dung không đồng nghĩa đã giao đọc/giao học; cần thực hiện bước giao riêng.",
    ],
  },
  {
    id: "thong-bao",
    title: "12. Thông báo và nhắc hạn",
    audience: "Tất cả người dùng",
    intro:
      "Chuông thông báo tập hợp giao đọc/giao học, yêu cầu duyệt, kết quả duyệt và nhắc hạn.",
    steps: [
      "Bấm biểu tượng chuông trên đầu trang hoặc Thông báo ở thanh dưới trên điện thoại.",
      "Lọc Chỉ chưa đọc nếu cần, mở thông báo để tới công việc; đánh dấu từng thông báo hoặc tất cả đã đọc khi đã kiểm tra.",
      "Theo dõi nhắc trước hạn và quá hạn. Nếu công việc vẫn chưa hoàn thành, mở nhiệm vụ và thực hiện thao tác đọc/học/duyệt tương ứng.",
    ],
    notes: [
      "Đánh dấu thông báo đã đọc không hoàn thành nhiệm vụ. Hiện chỉ có thông báo trong website, chưa gửi email/SMS/push khi đóng trình duyệt; chưa có nhắc người duyệt theo hạn xử lý.",
    ],
  },
  {
    id: "bao-cao",
    title: "13. Báo cáo quản lý và xuất Excel",
    audience: "Trưởng bộ phận, HR và người có quyền",
    href: "/reports",
    intro:
      "Tổng hợp đọc tài liệu, học & thi, chờ phê duyệt và sự cố tái diễn theo phạm vi được cấp.",
    steps: [
      "Vào Báo cáo quản lý, chọn nhóm báo cáo và phạm vi bộ phận được phép xem.",
      "Chọn khoảng ngày, trạng thái hoặc từ khóa rồi áp dụng bộ lọc; xem thống kê và các trang kết quả.",
      "Dùng Xuất Excel (.xlsx) để lấy toàn bộ kết quả khớp bộ lọc, không chỉ trang đang xem. Đối chiếu sheet thông tin để biết thời điểm và bộ lọc xuất.",
      "Nếu vượt 10.000 dòng, thu hẹp khoảng ngày hoặc bộ lọc rồi xuất lại. Giữ file báo cáo tại nơi được phép vì có dữ liệu nội bộ.",
    ],
    notes: [
      "Đọc/học lọc theo ngày giao; chờ duyệt theo ngày gửi; sự cố theo phát sinh/tái diễn trong kỳ. Khoảng ngày tối đa 366 ngày. Dữ liệu có thể thay đổi giữa lúc xem và xuất; kiểm tra thời điểm tạo báo cáo.",
    ],
  },
  {
    id: "quan-tri",
    title: "14. Quản trị nhân sự, thẻ và thiết bị",
    audience: "Quản trị kỹ thuật và quản trị tối cao",
    href: "/admin/users",
    intro:
      "Quản lý tổ chức và tài khoản độc lập của JKC; chỉ thực hiện theo phân công được phê duyệt.",
    steps: [
      "Vào Quản trị nhân sự, tìm/lọc tài khoản hoặc tạo nhân viên với bộ phận và mật khẩu ban đầu. Chuyển mật khẩu qua kênh riêng; người dùng phải đổi ở lần đầu.",
      "Để tạo hàng loạt, chọn Nhập từ Excel → Tải file Excel mẫu. Điền sheet Tai khoan từ dòng 2 với tên đăng nhập, mã nhân viên, họ tên và mã phòng ban (tra mã trong sheet Phong ban). Giữ mã dạng Văn bản để không mất số 0 đầu.",
      "Chọn file .xlsx (tối đa 1 MiB, 100 dòng) rồi Kiểm tra danh sách. Sửa các dòng lỗi và chọn lại file; khi tất cả hợp lệ, bấm Xác nhận tạo. Nếu có lỗi, không tạo một phần danh sách; tài khoản đã tồn tại không bị sửa.",
      "Sau khi nhập thành công, tải file kết quả chứa mật khẩu tạm riêng cho từng người và chuyển qua kênh riêng. Có thể tải lại trong bảng nhập trước khi đóng/rời trang; nếu mất file, liên hệ người phụ trách đặt lại mật khẩu. Import chỉ cấp vai trò nhân viên, bắt buộc đổi mật khẩu lần đầu.",
      "Sửa thông tin, bộ phận, trạng thái và phạm vi trưởng bộ phận nếu được phép; kiểm tra lý do thay đổi trước khi lưu. Tên đăng nhập giữ cố định.",
      "Quản lý phòng ban, quan hệ cha/con và hoạt động. Hệ thống có thể chặn ngừng bộ phận còn nhân sự, phạm vi quyền hoặc phòng ban con hoạt động.",
      "Vào Thẻ & thiết bị để quản lý danh mục phục vụ phân loại/tra cứu; gắn thiết bị với công đoạn và dùng tên/mã nhất quán.",
      "Việc cấp HR, TECH_ADMIN, SUPER_ADMIN và hỗ trợ đặt lại mật khẩu cần quy trình người phụ trách hệ thống; không tự cấp quyền qua tài khoản nhân viên thông thường.",
    ],
    notes: [
      "Đổi bộ phận/phạm vi hoặc khóa/mở tài khoản có thể thu hồi phiên cũ: thông báo người dùng đăng nhập lại. Không xóa lịch sử đọc/học để sửa kết quả. Odoo hiện chưa đồng bộ thật; không dùng mật khẩu Odoo để tạo tài khoản.",
    ],
  },
  {
    id: "xu-ly-vuong-mac",
    title: "15. Xử lý vướng mắc thường gặp",
    audience: "Tất cả người dùng",
    intro: "Kiểm tra tình huống trước khi gửi yêu cầu hỗ trợ.",
    steps: [
      "Không thấy bài hoặc menu: xóa bớt bộ lọc, kiểm tra đúng tài khoản và bộ phận; nhờ người phụ trách kiểm tra trạng thái duyệt và quyền truy cập.",
      "Không tải được tệp: kiểm tra kết nối, định dạng/kích thước và thông báo lỗi. Tệp cần qua kiểm tra an toàn; không đổi đuôi để cố tải lên.",
      "Mạng chậm/mất mạng: giữ lại nội dung đang nhập ở nơi nội bộ được phép, chờ kết nối rồi thử lại. Khi chưa rõ thao tác đã thành công chưa, tải lại trạng thái trước khi gửi thêm.",
      "Không sửa/duyệt được: kiểm tra quyền, tác giả và trạng thái; bản đang chờ hoặc đã ban hành không sửa như bản nháp. Dùng quy trình tạo phiên bản mới khi phù hợp.",
      "Cần hỗ trợ: gửi tên phân hệ, bước thao tác, thời điểm, thông báo lỗi và ảnh đã che thông tin nhạy cảm cho người phụ trách nội bộ. Không gửi mật khẩu hoặc mã đặt lại.",
    ],
    notes: [
      "Các tính năng QR máy, OCR, trợ lý AI, tự lưu nháp, lộ trình theo vị trí và nhắc rà soát tài liệu mới là đề xuất, chưa phải chức năng có trong hướng dẫn này.",
    ],
  },
];
