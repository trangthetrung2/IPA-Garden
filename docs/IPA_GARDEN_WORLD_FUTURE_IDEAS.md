# IPA Garden World — Ý tưởng mini game tương lai

**Ngày tổng hợp:** 09/12/2026  
**Trạng thái:** Thiết kế / backlog tương lai, chưa phải yêu cầu triển khai ngay.  
**Phạm vi:** Ghi lại các ý tưởng của chủ dự án và các cơ chế đã thống nhất trong cuộc trao đổi ngày 08–09/12/2026. Những chi tiết chưa chốt được ghi riêng ở cuối. Khi thiết kế thay đổi, ưu tiên quyết định mới nhất.

## 1. Tầm nhìn

- Một thế giới RPG 2D nhỏ, thư giãn, phong cách đồ họa pixel art gợi nhớ Stardew Valley và Harvest Moon: Friends of Mineral Town.
- Mini game có gameplay riêng, tách khỏi màn hình luyện IPA chính, nhưng liên kết với tài nguyên và kinh tế IPA Garden.
- Không làm thành một game nông trại quá nặng hoặc phức tạp. Không cần chu kỳ ngày/đêm, sinh tồn, áp lực cày cuốc hay lịch hoạt động bắt buộc.
- Mục đích: tạo thêm lý do học tiếng Anh, khám phá thế giới, sưu tầm tài nguyên và tận hưởng nông trại.
- Ưu tiên đồ họa đẹp, animation đi bộ tự nhiên, chơi tốt trên điện thoại màn hình dọc bằng một tay.

## 2. Cách vào thế giới và bản đồ

Ba khu hiện có trên giao diện chính: Farm, Truck (đổi tên thành Road), City. Giữ ý tưởng bấm lần đầu để mở thông tin/nâng cấp của khu; bấm ảnh lần tiếp theo để vào mini game thay cho màn hình “tính năng đang phát triển”.

Farm, Road và City không phải ba mini game tách biệt: chúng là các vùng của cùng một thế giới, dùng chung nhân vật, điều khiển và kho đồ. Vào bằng khu nào thì xuất hiện ở khu tương ứng; sau đó có thể đi qua lại giữa các vùng.

```text
                      Mountain / Mine
                             |
Forest -------------------- Farm ---- Road ---- City
(hot spring, lake)           |        (Truck)
                         Beach / Sea
```

- Farm là hub chính, có bốn lối ra.
- Trái: Forest, có rừng, hồ và suối nước nóng.
- Trên: Mountain, có cửa vào Mine Runner.
- Dưới: Beach/Sea, khu vực câu cá biển.
- Phải: Road, có xe tải đậu sẵn; có thể đi bộ hoặc lên xe để di chuyển. Road nối tiếp City.
- City: giao tiếp NPC, cửa hàng, các dịch vụ và chế tác.
- Farm là nơi thư giãn, có thể bố trí cây cối, vật nuôi và đồ trang trí. Chi tiết trồng trọt/chăn nuôi chưa chốt.
- Hướng phát triển: có thể thăm nông trại của người khác; chưa yêu cầu multiplayer đồng thời. Có thể dùng dữ liệu bố trí công khai để tham quan bất đồng bộ (phương án kỹ thuật, chưa triển khai).

## 3. Nhân vật và điều khiển thế giới

- Màn hình dọc, thao tác một tay; joystick đặt giữa theo chiều ngang, ở vị trí dưới thuận tiện cho ngón tay.
- Nhân vật di chuyển bốn hướng; sprite đi bộ cần luân phiên chân trái/phải, tay đánh ngược nhịp chân. Đặc biệt chú ý animation khi đi ngang. Ưu tiên thiết kế nhân vật trước, tùy chỉnh tóc, trang phục, mũ và công cụ sau.
- Action chỉ hiện dạng pop-up khi nhân vật đủ gần và hướng mặt về đối tượng có thể tương tác; biến mất khi không còn đủ điều kiện.
- Ví dụ: tới điểm câu có gợn nước thì hiện Câu cá; tới NPC thì hiện Trò chuyện; tới xe tải thì hiện thao tác phù hợp.
- Đồ họa tham khảo Harvest Moon FOMT / Stardew Valley, không đưa sprite game thương mại nguyên bản vào bản phát hành nếu chưa có quyền.

## 4. Fishing — Câu cá

### 4.1. Điểm câu cá

Không phải đứng ở bất kỳ bờ sông, hồ hoặc biển nào cũng câu được. Chỉ câu tại Fishing Spot có dấu hiệu rõ ràng như gợn nước, nước động hoặc bong bóng. Đứng gần và hướng mặt về điểm đó thì hiện nút Câu cá.

Khi bấm, chuyển sang cảnh câu cá nhìn ngang, thấy mặt nước, dây câu và sinh vật dưới nước, tham khảo cách trình bày của Breath of Fire. Có nhiều loài cá. Số lượng, đặc tính, vị trí và tỷ lệ từng loài sẽ thiết kế sau.

### 4.2. Trắc nghiệm Anh–Anh

Khi sinh vật cắn câu, hiển thị từ tiếng Anh và các lựa chọn nghĩa/định nghĩa bằng tiếng Anh. Dữ liệu câu hỏi sẽ làm thành file riêng sau, chưa có nội dung chính thức.

Cơ chế mới nhất là thanh kéo co hai phía, có vạch đánh dấu chính giữa, thay cho cơ chế cũ “sai một câu là đứt dây ngay”.

- Trả lời đúng: dịch thanh về phía người chơi theo sức mạnh cần câu.
- Theo thời gian thực, sinh vật tự kéo thanh về phía nó.
- Trả lời sai: thanh dịch 5 HP về phía sinh vật.
- Chạm đầu phía người chơi: câu thành công.
- Chạm đầu phía sinh vật: thoát câu (cách diễn giải từ mô hình kéo co; cần xác nhận khi triển khai).
- Minh họa dùng điểm bắt đầu ở giữa thanh (cá thường 15/30, mực 50/100); đây là cách hiểu của thiết kế hiện tại, chưa có xác nhận riêng về quy ước HP bắt đầu.

| Sinh vật | Tổng độ dài thanh HP | Lực kéo mỗi giây | Phạt khi trả lời sai |
|---|---:|---:|---:|
| Cá thường | 30 | 1 HP | 5 HP về phía cá |
| Treasure Squid | 100 | 5 HP | 5 HP về phía mực và mất một viên đá quý còn trong rương |

### 4.3. Treasure Squid — Mực ôm kho báu

- Sinh vật hiếm xuất hiện trong mini game câu cá, ôm rương chứa nhiều viên đá quý.
- Mực có 100 HP và kéo thanh 5 HP/giây, khó câu hơn cá thường.
- Khi trả lời sai, không đứt dây ngay. Một viên đá quý ngẫu nhiên trong rương rơi xuống, chìm đến đáy biển rồi biến mất; đồng thời áp dụng phạt kéo co.
- Nếu câu thành công, nhận rương và toàn bộ đá quý còn lại.
- Nếu đá quý đã rơi hết nhưng vẫn câu thành công, nhận rương rỗng.
- Loại đá quý dùng chung bảng phân bố tại mục 7.
- Lucky Charm nhân 3 xác suất xuất hiện Treasure Squid, không tăng sát thương cần câu.
- Chưa chốt xác suất xuất hiện cơ bản và số viên đá quý ban đầu trong rương; 1% và 3–5 viên từng được đề xuất, không phải số liệu chính thức.

### 4.4. Cần câu và Fisherman

NPC Fisherman bán các loại mồi câu, nâng cấp cần câu và mua cá người chơi bắt được. Cần câu tốt hơn làm tăng số HP kéo về phía người chơi khi trả lời đúng.

| Cấp cần | Sức mạnh mỗi câu đúng |
|---:|---:|
| 1 (mặc định) | 10 |
| 2 | 12 |
| 3 | 14 |
| 4 | 16 |
| 5 | 18 |
| 6 | 20 |

Tên từng cấp, chi phí nâng cấp, các loại mồi, ảnh hưởng của mồi, giá mua cá và vị trí NPC cụ thể chưa chốt.

## 5. Mine Runner — Mỏ ba đường ray

**Thay thế hoàn toàn thiết kế mỏ đi bộ từng tầng, hố và thang kiểu Stardew Valley trước đó.** Không triển khai hai mô hình song song.

### 5.1. Gameplay

- Dạng endless runner / game đua với ba đường ray, màn hình dọc.
- Nhân vật đứng trên xe dạng bàn trượt, xe tự chạy.
- Bắt đầu mỗi lượt với 5 tim; có thể dùng đơn vị nội bộ là 10 nửa tim.
- Có đá thường, dơi, quặng làm vật cản. Va chạm gây mất 1 tim.
- Hộp đồ ăn hoặc nước tăng lực xuất hiện ngẫu nhiên ở một ray, đi qua để hồi 1/2 tim; không vượt quá 5 tim.
- Dơi có thể né bằng cách ngồi hoặc đổi ray; đá thường né bằng đổi ray; quặng có thể đập hoặc né.

### 5.2. Điều khiển

| Vuốt | Tác dụng |
|---|---|
| Trái | Sang ray bên trái |
| Phải | Sang ray bên phải |
| Lên khi đứng | Vung búa |
| Xuống | Ngồi xuống |
| Lên khi đang ngồi | Đứng dậy, sau đó mới có thể vung búa |

Ngồi duy trì cho tới khi đứng dậy. Việc đứng dậy cần thời gian, vì vậy ngồi liên tục để né dơi sẽ khiến khó kịp đập quặng. Quy ước số lần vuốt để chuyển từ ngồi sang vung búa cần kiểm tra trong prototype; bảng thao tác đã thống nhất dùng vuốt lên để đứng rồi vuốt lên khi đứng để đánh.

### 5.3. Trắc nghiệm khi vung búa trúng mục tiêu

Khi búa trúng dơi hoặc quặng, mở hộp 3 câu hỏi từ vựng Anh–Anh, cùng dạng với Fishing.

- Tạm dừng chuyển động Mine Runner khi đang trả lời.
- Đúng cả 3 câu: giết dơi (không nhận gì) hoặc đập quặng (nhận Ore hoặc đá quý).
- Sai ít nhất một câu: mất 1 tim và thất bại lượt trắc nghiệm; không nhận thưởng từ mục tiêu đó.
- Khi kết thúc trắc nghiệm, tiếp tục chạy.
- Không để cùng một mục tiêu gây mất tim hai lần vì vừa trả lời sai vừa bị xử lý va chạm lặp lại (lưu ý triển khai).

### 5.4. Thông số đã được đồng ý

| Thông số | Giá trị |
|---|---|
| Xuống tầng | Tự động sau một quãng đường |
| Tốc độ xe | Tăng dần theo tầng |
| Thời gian vung búa | 0,5 giây |
| Thời gian đứng dậy | 0,5 giây |
| Bất tử sau va chạm | 1 giây |
| Trả lời câu hỏi | Tạm dừng đường ray |
| Hết máu | Trở về cửa mỏ, giữ vật phẩm đã nhận |
| Giới hạn tầng | Không giới hạn |
| Lucky Charm trong lúc trả lời câu hỏi Mine | Tạm dừng đếm ngược |

Quãng đường mỗi tầng, hàm tăng tốc, quy tắc sinh vật cản và vùng va chạm cụ thể chưa chốt.

### 5.5. Nâng cấp búa

Blacksmith nâng cấp búa để tăng diện tích đánh trúng, giúp dễ canh mục tiêu hơn. Không bỏ yêu cầu trả lời 3 câu hỏi khi đánh trúng dơi/quặng. Kích thước vùng đánh trúng theo cấp, hướng mở rộng, số cấp và giá chưa chốt.

## 6. Xác suất Ore và đá quý khi khai thác

Khi phá quặng thành công trong Mine Runner, nhận Ore (quặng; thay cho thuật ngữ Mineral cũ) hoặc đá quý.

- Tầng 1–9: 100% Ore, 0% đá quý.
- Tầng 10: 99% Ore, 1% đá quý.
- Từ tầng 11 trở đi: xác suất Ore của tầng trước nhân 0,999 (giảm tương đối 0,1% nhân dồn, không phải giảm 0,1 điểm phần trăm).
- Đá quý là phần bù của xác suất Ore.
- Lucky Charm nhân 3 xác suất đá quý, giới hạn 100%; Ore là phần bù của tỷ lệ sau khi áp dụng Lucky Charm.
- Khi ra đá quý, random loại đá theo bảng mục 7.

```js
function getGemChance(floor, luckyCharm = false) {
  if (floor < 10) return 0;
  const base = 1 - 0.99 * Math.pow(0.999, floor - 10);
  return Math.min(1, base * (luckyCharm ? 3 : 1));
}
```

Ví dụ tầng 10: 1% bình thường, 3% khi có Lucky Charm. Công thức trên là tài liệu thiết kế, chưa phải thay đổi code game đang chạy.

## 7. Bảy loại đá quý — Bảng phân bố đã chốt

Đây là tỷ lệ có điều kiện: chỉ random bảng này khi hệ thống đã xác định nhận được một viên đá quý. Tổng 100%. Dùng chung cho Mine, từng viên trong kho báu Fishing và Blacksmith. Lucky Charm không làm thay đổi phân bố nội bộ này.

| Đá quý | Tên tiếng Việt | Độ hiếm trong game | Tỷ lệ |
|---|---|---|---:|
| Amethyst | Thạch anh tím | Common | 35% |
| Topaz | Hoàng ngọc | Uncommon | 25% |
| Aquamarine | Ngọc xanh biển | Rare | 18% |
| Emerald | Ngọc lục bảo | Very Rare | 10% |
| Ruby | Hồng ngọc | Epic | 7% |
| Sapphire | Lam ngọc | Legendary | 4% |
| Diamond | Kim cương | Mythic | 1% |

Ví dụ: tại tầng 10, xác suất nhận kim cương trên mỗi quặng phá thành công là 1% × 1% = 0,01% (bình thường).

## 8. Lucky Charm

- Vật phẩm tiêu hao, hiệu lực 15 phút.
- Tăng xác suất nhận đá quý trong Mine và xác suất xuất hiện Treasure Squid trong Fishing lên gấp 3 lần; giới hạn xác suất ở 100%.
- Có hiệu lực khi chuyển giữa các khu vực trong thời gian còn lại.
- Tạm dừng đếm ngược trong hộp câu hỏi Mine (đã thống nhất).
- **Không có tác dụng khi đập Ore ở Blacksmith.**
- Cách sở hữu, giá, xử lý dùng nhiều charm liên tiếp, offline và thời gian tại các màn hình khác chưa chốt.

## 9. Blacksmith — Thợ rèn

NPC tại City có hai dịch vụ: nâng cấp búa (mục 5.5) và đập Ore.

### 9.1. Đập Ore

Người chơi chọn số lượng Ore muốn đập, trả 1$ cho mỗi Ore. Có thể đập nhiều Ore cùng lúc.

Mỗi Ore cho đúng một nhóm phần thưởng, ba nhóm loại trừ nhau:

| Phần thưởng | Xác suất | Số lượng |
|---|---:|---|
| Stone (đá) | 94% | 1 |
| Money (tiền) | 5% | Ngẫu nhiên 1–10$ |
| Gemstone (đá quý) | 1% | 1 viên, theo bảng mục 7 |

Tổng 100%. Không áp dụng Lucky Charm. Không dùng tỷ lệ 95/5/1 hoặc phép random đá quý độc lập của đề xuất cũ.

### 9.2. Hiệu ứng mở thưởng

- Thợ rèn bắt đầu đập sau khi người chơi xác nhận số lượng và trả phí.
- Vật phẩm hiện dần, tổng số cập nhật theo tiến trình, dạng mở thưởng gacha bằng tài nguyên trong game.
- Ví dụ bảng kết quả: Stone ×800, Money +125$, Ruby ×1, Diamond ×1 (chỉ minh họa cách hiển thị, không phải tỷ lệ cam kết).
- Có thể thêm animation vung búa, tia lửa, âm thanh, hiệu ứng riêng khi nhận đá quý và nút bỏ qua animation (chi tiết hình ảnh đề xuất).
- Lưu ý triển khai: quyết toán tiền, Ore và phần thưởng đúng một lần; kết quả cố định sau giao dịch thành công. Animation chỉ để trình bày, không random lại nếu thoát hoặc F5.

Kỳ vọng trên 1.000 Ore, nếu tiền 1–10$ phân bố đều: 940 Stone, 275$ tiền nhận lại, 10 đá quý; trả phí 1.000$, chi phí ròng trung bình 725$ (chưa tính giá trị Stone và đá quý).

## 10. City — Trang sức và quà tặng NPC

### 10.1. Đá quý và cửa hàng trang sức

Hai công dụng đã chốt của đá quý:

1. Bán lấy tiền.
2. Mang đến cửa hàng trang sức tại City để chế tác trang sức.

Trang sức kết hợp kiểu trang sức và chất liệu đá quý. Ví dụ: nhẫn kim cương, vòng tay thạch anh tím, dây chuyền hồng ngọc. Danh sách loại trang sức chính thức, giá bán đá quý, chi phí và công thức chế tác chưa chốt.

### 10.2. Daily Gift Request

- Mỗi ngày chỉ có **một NPC muốn nhận quà**.
- Khi trò chuyện, NPC đề cập bằng tiếng Anh loại trang sức và chất liệu họ thích.
- Người chơi đi dạo City, trò chuyện để tìm NPC có yêu cầu trong ngày, đọc hiểu lời thoại để xác định trang sức cần tặng.
- Tặng đúng trang sức sẽ nhận phần thưởng ngẫu nhiên, có thể là vật phẩm hiếm.
- Không biến thành hệ thống nhiệm vụ bắt buộc; người chơi có thể bỏ qua ngày đó.
- Hướng triển khai dự kiến: một lần nhận thưởng/ngày, đồng bộ mốc ngày mới 07:00 hiện có của IPA Garden; lưu trạng thái NPC/yêu cầu/đã nhận thưởng để tránh F5 hoặc đổi thiết bị random lại. Quy tắc chọn NPC, chọn trang sức và phạm vi yêu cầu theo tài khoản hay toàn hệ thống chưa có xác nhận riêng.
- Chưa chốt bảng vật phẩm thưởng, tỷ lệ từng độ hiếm hoặc quan hệ giữa giá trị món quà và độ hiếm phần thưởng.

## 11. Kết nối học tập và kinh tế

| Hoạt động | Giá trị học tập / gameplay |
|---|---|
| IPA Garden chính | Luyện phát âm, kiếm tiền |
| Fishing | Từ vựng Anh–Anh, tốc độ đọc hiểu; câu cá, săn kho báu |
| Mine Runner | Từ vựng Anh–Anh kết hợp phản xạ; kiếm Ore và đá quý |
| Blacksmith | Tiêu tiền để xử lý Ore và nâng cấp búa |
| Fisherman | Bán cá lấy tiền, mua mồi và nâng cấp cần |
| Jeweler / City | Dùng đá quý chế tác trang sức; đọc hiểu hội thoại NPC |
| Farm | Thư giãn, bố trí và trưng bày thành quả |

Mine thiên về thử thách, tài nguyên và phản xạ; Fishing thiên về thư giãn, sưu tầm nhiều loài cá và kho báu. Chưa cân bằng chính xác thu nhập/giờ; cần prototype với bộ câu hỏi thực tế trước khi chốt.

## 12. Backlog các quyết định còn thiếu (không tự coi là đã chốt)

- File từ vựng Anh–Anh: định dạng, số lựa chọn, nguồn dữ liệu, độ khó và quy tắc chọn câu.
- Map chi tiết, điểm spawn, sprite/animation, tương tác xe tải, Farm và cách tham quan nông trại.
- Fishing: số điểm câu và cách tái xuất hiện; danh sách cá, tỷ lệ, HP từng loài; giá cá, mồi câu; tỷ lệ mực, số đá quý/rương; xác nhận hai đầu thanh kéo co và quy ước HP bắt đầu; giá nâng cấp cần.
- Mine: quãng đường mỗi tầng, tốc độ và spawn, hitbox theo cấp búa, xử lý nhịp chuyển tư thế/đánh, giá nâng cấp.
- Giá đá quý, công thức trang sức, bảng thưởng NPC, hội thoại và quy tắc reset/đồng bộ hằng ngày.
- Lucky Charm: nguồn nhận, cách xử lý cộng dồn hoặc gia hạn, trạng thái timer ở các màn hình ngoài Mine.
- Cân bằng kinh tế, lưu tiến trình, xử lý giao dịch đồng thời và phục hồi sau mất kết nối. Tận dụng Firebase hiện có nhưng không sửa cấu trúc dữ liệu trước khi thiết kế kỹ.

**Ngoài phạm vi bản này:** Các ý tưởng mới về chế tác vật phẩm tiêu hao bằng đá quý, nhà giả kim, bảo tàng, nâng cấp công cụ bằng đá quý hay công trình pha lê chưa được chủ dự án chọn. Không đưa chúng vào thiết kế đã chốt và không triển khai dựa trên tài liệu này.

---

Tài liệu là bản ghi ý tưởng để truy lại trong tương lai, không phải code hay cam kết phát hành. Chỉ bắt đầu triển khai khi chủ dự án yêu cầu.
