# Theo dõi Tiến độ & Đối chiếu Triển khai (Progress Tracker)

Cập nhật trạng thái từng hạng mục tại đây sau mỗi bước hoàn thành để tránh mất dấu khi chuyển phiên làm việc.
Ký hiệu: `[ ]` Chưa làm | `[/]` Đang làm | `[x]` Hoàn thành

---

## 1. Checklist Triển khai (Phần Bắt buộc)

### Giai đoạn 1: Khởi tạo & Kiến trúc Lưu trữ Kép
- [x] Khởi tạo project Node.js (CommonJS) theo cấu trúc MVC (`src/routes`, `controllers`, `services`, `validators`, `middleware`, `views`, `prisma`), kèm `.gitignore` và `.env.example`.
- [x] Cài đặt cấu hình Tailwind CSS + DaisyUI + EJS (`express-ejs-layouts`).
- [x] Thiết kế cấu trúc Storage Adapter (`src/services/storage/index.js`) chuyển đổi linh hoạt giữa `SeaweedFS S3` và `Local Filesystem`.
- [x] Thiết lập nhánh/cấu hình **Local Filesystem** (`LocalStorageDriver` giữ file sau khi restart server).
- [x] Thiết lập cấu hình **Docker + SeaweedFS (S3 Gateway)** trong `docker-compose.yml` + `S3StorageDriver` (`@aws-sdk/client-s3`). *(Lưu ý: cần bật Docker Desktop khi chạy `docker compose up -d`).*

### Giai đoạn 2: Database & Phân quyền (Auth + RBAC)
- [x] Thiết kế & tạo bảng `User`, `Photo`, `PhotoVariant` trong `prisma/schema.prisma` (DB chỉ lưu `storageKey` tương đối).
- [x] Xây dựng luồng Đăng ký / Đăng nhập / Đăng xuất (`src/services/auth.service.js`, `src/controllers/auth.controller.js`).
- [x] Áp dụng phân quyền: Guest xem Gallery; chỉ User đăng nhập mới được Upload; chỉ chính chủ (`userId`) mới được Xóa (`401`/`403` chống IDOR).

### Giai đoạn 3: Pipeline Upload & Bảo mật 4 Lớp
- [x] API Upload nhận 1–5 ảnh (`POST /api/photos/upload` với `fetch` + `FormData`, trình duyệt tự tạo `boundary`).
- [x] Chặn tổng request > 55 MiB $\rightarrow$ Trả về `HTTP 413` (`enforceRequestByteLimit`).
- [x] Chặn từng file > 10 MiB (không lưu file vượt ngưỡng).
- [x] Kiểm tra Magic Bytes (JPEG/PNG) + Giải mã an toàn (`failOn: 'error'`, từ chối file text đổi đuôi, file thiếu bytes).
- [x] Kiểm tra số pixel $\le$ 40 triệu pixel **trước khi** giải mã toàn bộ (`sharp.metadata()`).
- [x] Trả JSON Response chi tiết kết quả theo từng `index` (*Partial Success*).

### Giai đoạn 4: Xử lý Ảnh & Lưu trữ Bền vững
- [x] Chuẩn hóa ảnh: Auto-orient theo EXIF (`sharp().rotate()`) + Xóa sạch GPS/EXIF metadata.
- [x] Nén sang WebP và sinh tối đa 3 variants (`thumb`, `medium`, `large`).
- [x] Cơ chế Rollback: Tự động xóa file trong kho nếu ghi DB thất bại (`processAndSaveUploadBatch`).

### Giai đoạn 5: Phân phối Media & Giao diện Gallery
- [x] Endpoint `GET /media/*` trả đúng `Content-Type: image/webp` và `Cache-Control: public, max-age=31536000, immutable`.
- [x] Trang Gallery responsive + Trang chi tiết ảnh + Chức năng Xóa (`_method=DELETE` + PRG `303`, dọn sạch DB và kho).
- [x] Thẻ `<img>` có đủ 6 thuộc tính: `srcset`, `sizes`, `width`, `height`, `loading`, `alt`.
- [x] Giao diện Form Upload (1–5 ảnh) + Giao diện Đăng nhập / Đăng ký + Lọc "Ảnh của tôi".

### Giai đoạn 6: Kiểm thử & Thu thập Bằng chứng Nộp
- [x] Viết bộ test tự động (`tests/run-tests.js`), bộ sinh file mẫu (`tests/generate-test-fixtures.js`) và kịch bản nghiệm thu E2E thật (`tests/verify-e2e.js`).
- [x] Bật Docker Desktop (`docker compose up -d`), chạy `npx prisma migrate dev --name init` và khởi chạy server thực tế.
- [x] Nghiệm thu thực tế 8/8 tiêu chí Upload, Bảo mật 4 lớp, EXIF/GPS, DOM 6 thuộc tính, Headers, Rollback DB lỗi và Xóa sạch DB + SeaweedFS.

---

## 2. Checklist Phần Bonus (Thực hiện sau khi xong Giai đoạn 6)
- [ ] API & UI xem trước chỉnh sửa: Crop, Xoay (0/90/180/270), Lật ngang (boolean), Khôi phục từ bản gốc chuẩn hóa.
- [ ] Versioning thư mục (`photos/p01/v2/`), cập nhật `currentVersion` và dọn phiên bản cũ.

---

## 3. Nhật ký những gì đã Implement (Đối chiếu với Đề bài)
- **Đã hoàn thành toàn bộ mã nguồn phần Bắt buộc** theo kiến trúc MVC + SSR (Express + EJS + Tailwind/DaisyUI + Prisma + Sharp + Dual Storage).
- **Đã kiểm thử tự động pass 100%** các case bảo mật 4 lớp (`10 MiB`, `55 MiB`, `Magic Bytes`, `Pixel Bomb > 40M`, `Safe Decode ảnh thiếu bytes`, `Auto-orient EXIF`, `Strip GPS/EXIF`, `LocalStorage persistence & delete`, `401/404 guards`).
- **Sẵn sàng dữ liệu kiểm thử thủ công** tại `tests/fixtures_generated/` để bạn upload và chụp Network/DB nộp bài.
