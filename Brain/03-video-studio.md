# Video Studio — Các workflow nghiên cứu
Ngày: 2026-12-13 | Các phương án, chưa chọn triển khai.

Mục tiêu: video dọc TikTok/Shorts hoạt hình, lời Việt, có thể sản xuất hàng loạt và nguyên bản. VPS CPU-only điều phối/hậu kỳ, không kỳ vọng chạy Veo/Kling-class local.

## #001 CapCut Plugin + HappyWan + SeedAudio
Bài chia sẻ: ChatGPT Code/CapCut Plugin, kịch bản không lời 45s văn phòng, 2.5D, Happy Wan 1080p, SeedAudio 1.5. Cần xác minh credit, quyền thương mại, tiếng Việt, API/headless ARM. Dùng thử không đồng nghĩa miễn phí lâu dài.
Nguồn tham khảo: https://www.capcut.com/vi-vn/resource/how-to-use-capcut-in-chatgpt

## #002 Mesh 3D + Auto UV + texture tool
Tạo mesh, UV, texture bán tự động; Blender Python rig/animation/camera/lighting, xuất GLB và sprite 2D. Ảnh chia sẻ cho thấy script build nhân vật cổ trang, tích hợp tóc/kiếm, sửa clipping, render 400 frame 256x256 tám hướng (lời người đăng), idle/walk/run/attack. Chưa kiểm chứng repo hoặc thành phẩm chạy.
Tận dụng cho IPA Garden: render góc/pose từ cùng model thay vì AI vẽ từng frame, giữ anchor và nhịp tay chân. Có thể dùng toon shading giả 2D, Mixamo nếu giấy phép phù hợp. Render CPU chậm; tạo sprite một lần, tái sử dụng.

## #003 NotebookLM + ảnh tham chiếu + Google Flow
Video tham khảo -> phân tích kịch bản -> nhân vật riêng -> ảnh tham chiếu -> Flow từng cảnh -> FFmpeg/CapCut. NotebookLM YouTube chủ yếu transcript; TikTok trực tiếp chưa xác minh; Gemini phân tích MP4 phù hợp hơn cho hình/chuyển động. Không sao chép nhân vật/câu chuyện/asset có bản quyền.
Flow tạo video cloud, không cần GPU VPS; cần kiểm tra credit hiện hành và quyền tự động hóa. API không mặc nhiên dùng credit thuê bao web. Không tự động điều khiển web nếu chưa xác nhận được phép. Flow audio Việt có thể sai lời; TTS lồng tiếng là phương án kiểm soát.
Nguồn video tham khảo: https://vt.tiktok.com/ZSGhYHg5x/

## #004 Engine 2D/cutout tự động
Video mẫu tâm linh khoảng 64s, dọc, có lớp nhân vật, vật phẩm, chuyển động trượt/xoay/zoom/rung, pháp trận, mưa, tia sét, voice/subtitle. Quan sát phù hợp cutout/motion graphics; không chứng minh phương pháp sản xuất gốc.
Asset pack nhân vật/pose/miệng, background, VFX; JSON shot list có duration, background, character, action, voice, subtitle. SVG/Canvas/Remotion hoặc Synfig, FFmpeg; Rhubarb lip sync thử tiếng Việt; Azure/Piper TTS kiểm tra license. Render 720p thử rồi 1080x1920. Duyệt trước đăng qua API chính thức.
MVP: 1 nhân vật chính, 1 pháp sư, 1 quái, 3 nền, 6–8 cảnh. Khó nhất asset và diễn hoạt đẹp; không xây thư viện khổng lồ trước khi thử.
## Quyết định thử nghiệm
Flow/CapCut nhanh để thử chất lượng; 3D-to-2D hoặc engine 2D phù hợp tái sử dụng dài hạn. Deth có thể làm kịch bản/hậu kỳ song song các job khác; không tự mua credit, không đăng tự động khi chưa duyệt. Kiểm tra bản quyền, quy định AI disclosure và nội dung lặp của nền tảng.
