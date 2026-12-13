# IPA Garden — Sản phẩm và thương mại hóa
Ngày: 2026-12-13 | Trạng thái: đề xuất kinh doanh, cần kiểm tra code thực tế.

## Định vị
Game nông trại mà người chơi nói tiếng Anh để phát triển. Học phát âm, thu hoạch, bán nông sản, streak, hội thoại AI; không cạnh tranh trực diện bằng số lượng bài học với ứng dụng truyền thống.
Ưu tiên có 10 khách hàng trả tiền đầu tiên trước khi mở rộng tính năng.

## Mô hình thử nghiệm
- Free: luyện từ, chấm nhanh, farm, mini-game cơ bản, streak, leaderboard; quota AI giới hạn.
- Premium: chấm AI chuyên sâu, Road hội thoại, thống kê phát âm, lộ trình, mỹ phẩm trong game.
- Giá thử nghiệm: 49k/tháng, 129k/3 tháng, 399k/năm; Founder 599k giới hạn, không hứa cloud AI vô hạn trọn đời.
- Website trước, thử QR payOS/SePay; webhook xác thực, quyền Premium do backend kiểm soát.
- Ví dụ 2.000 người dùng hoạt động, 5% trả 49k = 4,9 triệu doanh thu tháng trước mọi chi phí; không phải dự báo.
- Đo chi phí AI cả free và paid, hoàn tiền, marketing, thuế, vận hành.

## Trước mở bán
Audit API keys backend, Firebase Auth/Rules/App Check, quota theo tài khoản, chống gian lận leaderboard, save/load và đồng bộ đa thiết bị; xóa dữ liệu leaderboard giả nếu còn; kiểm tra bản quyền sprite (đặc biệt asset Harvest Moon nếu còn), từ điển, âm thanh, giấy phép thương mại AI, quyền riêng tư giọng nói và trẻ em, điều khoản thanh toán/hoàn tiền, nghĩa vụ kinh doanh/thuế tại Việt Nam. Chưa xác nhận đã hoàn thành.

## Marketing
Quay gameplay thật: đọc đúng để thu hoạch, thử thách 5 từ, hành trình làm game; TikTok/Shorts/Facebook; 30 người thử, đo retention và tỷ lệ mua; Deth hỗ trợ nghiên cứu và kịch bản. Chưa đầu tư quảng cáo lớn.
## Ý tưởng gameplay
Farm, Road, City; câu cá, mỏ, thợ rèn, đá quý, Lucky Charm, quà NPC; tạo liên kết kinh tế giữa các hệ thống. Tách ý tưởng khỏi trạng thái triển khai. Economy sink, loot gradient, pity timer (không gắn với mua ngẫu nhiên bằng tiền thật), input buffering, invisible tutorial.
