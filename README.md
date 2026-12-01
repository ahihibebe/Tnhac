# TNhac — Trình Nghe Nhạc Cá Nhân Nền Trắng

<!-- APK_RELEASE_START -->
## 📦 Tải ứng dụng Android (Release APK)

[![Tải APK Mới Nhất](https://img.shields.io/badge/Download_APK-v1.0.0.14-0284c7?style=for-the-badge&logo=android&logoColor=white)](https://github.com/ahihibebe/Tnhac/releases/latest/download/TNhac-release.apk) [![GitHub Release](https://img.shields.io/github/v/release/ahihibebe/Tnhac?style=for-the-badge&color=0f172a)](https://github.com/ahihibebe/Tnhac/releases/tag/v1.0.0.14)

- **Phiên bản mới nhất:** [v1.0.0.14](https://github.com/ahihibebe/Tnhac/releases/tag/v1.0.0.14)
- **Tải trực tiếp APK:** [TNhac-release.apk](https://github.com/ahihibebe/Tnhac/releases/latest/download/TNhac-release.apk) (~6 MB)
- **Cập nhật tự động:** 2026-12-01 13:01 UTC
- **SHA-256:** `ac6ed447932368fdeaec4d72c216bb816cf278d5b6120dce78a1dfe16f3d2504`
<!-- APK_RELEASE_END -->

---

## Tính năng chính

- **Giao diện nền trắng phong cách TTPod**: Sóng cột nhảy theo tần số âm thanh thực tế, sóng lượn, đĩa xoay, Equalizer 5 băng tần và lời bài hát LRC đồng bộ theo thời gian.
- **Tùy biến ảnh nền & độ trong suốt**: Thanh trượt độ mờ, lớp phủ trắng và độ trong suốt thẻ nội dung.
- **Đồng bộ Backblaze B2**: Tải nhiều bài hát cùng lúc, chỉnh sửa thông tin/đổi tên tệp và xóa đồng bộ trực tiếp trên Backblaze.com, tự động nhận diện cover (ID3v2/FLAC/M4A & tìm kiếm trực tuyến).
- **Kho nhạc Online / Offline**: Lọc theo định dạng (`MP3`, `FLAC`, `WAV`, `M4A / AAC`, `OGG`, `320 / Lossless`) và quét thư mục `Download` / tệp nhạc có sẵn trên máy.
- **Nghe nhạc chạy nền & Chromecast**: Hỗ trợ điều khiển trên màn hình khóa (Media Session API) và truyền phát nhạc kèm ảnh bìa lên Chromecast / Google TV cùng mạng Wi-Fi.

## Build tự động Release APK lên trang chủ Repo

Workflow `.github/workflows/release-apk.yml` được cấu hình để chạy tự động mỗi khi:
- Đẩy code lên nhánh `main` hoặc `master`
- Tạo tag phiên bản mới (ví dụ `v1.0.1`)
- Hoặc bấm **Run workflow** thủ công trong tab **Actions** trên GitHub

### Biến cấu hình tùy chọn trên GitHub Repository
- **Variables → `TNHAC_SERVER_URL`** *(khuyến nghị)*: Điền địa chỉ máy chủ web TNhac của bạn (ví dụ `https://your-tnhac-app.run.app`) nếu muốn bản APK kết nối trực tiếp tới kho nhạc Online & Backblaze B2.
- **Secrets → `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`** *(tùy chọn)*: Dùng keystore riêng để ký APK cố định giữa các bản cập nhật; nếu bỏ trống, workflow sẽ tự tạo khóa ký phát hành hợp lệ để cài đặt trực tiếp trên Android.
