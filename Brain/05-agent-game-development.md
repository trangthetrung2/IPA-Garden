# Agent game development — Quy trình và QA
Ngày: 2026-12-13. Nguồn: bài người dùng gửi về phương pháp agent (gán cho Lauren Tan; chưa xác minh nguồn gốc), case Slotbound, trao đổi về vibe coding.

## Quy trình
1. /plan + /grill-me 2–3 lượt; làm rõ core loop, phạm vi, invariant.
2. Prototype 3–5 bản nhỏ trên branch/worktree riêng khi thiết kế chưa rõ; playtest chọn bản hay, lưu tham chiếu thay vì xóa vội.
3. Lead chia milestone; Builder triển khai; Destroyer phá game; Balance phân tích chiến thuật; Visual và Performance QA.
4. /goal từng milestone, test thật; ghi plan.md, future-plan.md, progress.md; session mới khi context lớn. Báo cáo ngắn kèm test evidence.
5. Regression test, screenshot/video QA, benchmark, review rồi mới release.

## Testing
Tách simulation khỏi render; deterministic seed, replay, headless bot bằng code (không gọi LLM mỗi bước). Mở rộng 100 -> 1.000 -> 10.000 lượt tùy chi phí. Bot thử chiến thuật cực đoan và hành vi đối nghịch trên game của mình; không tấn công hệ thống bên ngoài. Lưu seed, trạng thái, phiên bản, bước tái hiện. Mỗi bug có regression/property test vĩnh viễn; không nới test để pass.
Invariant: không nhân đôi đồ, tiền âm ngoài thiết kế, softlock, clipping, nhận thưởng hai lần, lỗi save/load, race đa thiết bị, retry thanh toán. IPA Garden: bán cùng vật phẩm, thoát sau nhận thưởng, thay giờ, Lucky Charm, farm/mỏ/câu cá, cloud sync. Kiểm tra cả trạng thái hợp lệ và counterexample; test không phải chứng minh toán học tổng quát.
Balance: mô phỏng nhiều build, tìm chiến thuật áp đảo; giữ emergent gameplay vui; không ép mọi tỷ lệ thắng về 50%. Human playtest bắt buộc.
Performance: stress test theo thiết bị mục tiêu, đo FPS/frame time/RAM/CPU; 200 xe/120 FPS chỉ là ví dụ không phải yêu cầu mọi game. Refactor có test, không xóa nửa codebase tùy tiện.

## 28 thuật ngữ thiết kế
- Combat/network: favor the shooter, bullet magnetism, hit confirmation.
- Audio: sound occlusion, audio prioritization, audio ducking.
- Readability/world: silhouette readability, 40-second rule (heuristic), visual weenies, sightlines.
- Movement: air strafing, momentum preservation, coyote time, input buffering.
- Physics: weight transfer, drift forgiveness, active ragdolls, systemic interactions.
- UX: diegetic UI, invisible tutorial.
- Economy/loot: loot gradient, variable-ratio rewards, pity timer, economy sink, encumbrance.
- Difficulty: rubber banding, one-shot protection, AI director.
Chọn theo thể loại; không biến phần thưởng ngẫu nhiên thành cơ chế mua bán/cá cược gây hại.

## Quy tắc cho agent
Không sửa ngoài phạm vi; không tự deploy; phải boot game và chạy test thật; ghi rõ cái chưa test, blockers; không nói pass nếu chưa có bằng chứng. Dùng deterministic script cho tác vụ lặp, giới hạn đồng thời/thời gian/quota. Duy trì invariants.md, bug-registry.md, test-report.md bên cạnh plan/progress/future-plan. Deth phân tích log và chạy test, Tobias giám sát, Codex/Astra sửa phức tạp, người quyết định gameplay.
