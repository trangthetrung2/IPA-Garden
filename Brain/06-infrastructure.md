# Hạ tầng, ưu đãi và vận hành
Ngày: 2026-12-13 | Không lưu địa chỉ, credentials hoặc cấu hình nhạy cảm.

## Oracle
VPS ARM64 4 OCPU, 24 GB RAM danh nghĩa, CPU-only; kiểm tra gần nhất khoảng 23 GiB RAM, 21 GiB khả dụng, 184 GB trống trước tải model. OpenClaw chạy Docker, Tobias cá nhân và Tobias-group riêng; Deth Ollama container đã xuất hiện. Không thay hệ điều hành/compose hoặc mở port công khai khi chưa được giao.
Tobias-group: SSH sandbox riêng, quyền read/write, mạng nội bộ và firewall chặn hướng sandbox -> gateway/host/Internet theo các test; đã ghi/đọc file test trong sandbox sau OAuth và runtime override. Chưa chứng minh cách ly tuyệt đối hoặc hoàn thành Zalo group auto-save. Không cấp exec để chữa lỗi model.
Cockpit/Tailscale/SSH: không ghi địa chỉ hoặc key. Nếu ping/SSH được nhưng 9090 refused thì kiểm tra socket/firewall; SSH publickey denied cần đúng key, không tắt xác thực.

## Tobias chậm/treo
Log ngày 13/12: Gateway healthy, CPU/RAM thấp, Gemini 3.5 Flash Lite 429, automation binding error, cùng runId lặp tới request 14; cron list chỉ có Memory Dreaming, chưa thấy job 30 giây. Dashboard cho thấy TPM đỉnh khoảng 430k vượt đường giới hạn khoảng 250k, RPM/RPD thấp; nghi context lớn + retry, chưa xác nhận quota cụ thể từ error body. Restart được đề xuất để ngắt run, chưa xác nhận đã thực hiện; người dùng tạm dừng để học.
Bước tiếp: kiểm tra model chính/fallback, usage thật từng request, compaction/context 32–64k thử, truy xuất memory liên quan, giới hạn retry/backoff, tách tác vụ nền; không xóa memory, không mua API vội. Công việc lặp dùng script.
Gemini web/Flow: thuê bao web không đồng nghĩa API; tích hợp trình duyệt cần xác minh điều khoản, không bypass CAPTCHA/quota; OAuth chính thức theo gói cần tra lại.

## Solare
https://me.solare.cc/
Ảnh giao diện 13/12: Dawn 0 EUR, CPU 100% (quota 1 core theo mô tả upgrade), RAM 5 GB, disk 25 GB, 2 server. Solar €2.99/tháng 300%/11GB/65GB/4 server, 300 Sun/tháng +20/ngày, giảm upgrade 25%. Zenith €6.99/tháng 600%/19GB/125GB/7 server, 800 Sun/tháng +50/ngày, giảm 40%. Dawn 5 Sun/ngày, streak tới +60% theo UI.
Sun pack 250 €2.49; 550 €4.99; 1150 €9.99; 2400 €19.99; 6250 €49.99.
Upgrade UI ghi vĩnh viễn: +50% CPU 100, +1GB RAM 125, +5GB disk 75, slot 150, port 50, backup 60, database 40; Power Bundle 480 (+100% CPU, 2GB, 10GB), Network 200. Giảm giá combo cộng dồn chưa xác nhận.
KVM có root/SSH/kernel riêng, shared public IPv4 và port mapping theo UI. Amsterdam/London/Mac Mini M1 có No VPS. LA02 200 Sun trả một lần lúc tạo, Mumbai 500 Sun private seat không hoàn tiền/không lifetime. Paris và LA01 Customers, không thấy No VPS trong ảnh, cần xác nhận sau unlock. Customers mở khóa khi mua gói Sun bất kỳ hoặc thuê bao; chưa chắc quyền giữ sau hủy.
Chiến thuật đề xuất: Solar/Zenith một tháng, tích Sun và mua upgrade trước về Dawn. 30 ngày không streak: 900/2300 Sun cộng số dư. Cần xác minh tài nguyên giữ sau hủy, giảm combo, duy trì node, nhận Sun đủ và chính sách. Chưa xác nhận mua. Không dùng dịch vụ mới cho dữ liệu quan trọng/production khi chưa test backup và uptime.
