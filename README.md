# Photo Gallery End-to-End — Project Tracking Kit

Tài liệu này là **bộ khung theo dõi tổng quát** cho dự án **Photo Gallery End-to-End**, giúp duy trì mạch công việc liên tục giữa các phiên làm việc (tránh mất ngữ cảnh khi hết token).

---

## 1. Mục tiêu dự án
Xây dựng hệ thống web xử lý và phân phối ảnh khép kín (**End-to-End**):
`Upload (Client)` $\rightarrow$ `Kiểm duyệt 4 lớp & Xử lý (Server)` $\rightarrow$ `Lưu trữ bền vững (Storage & DB)` $\rightarrow$ `Phân phối tối ưu (CDN/Gallery)`.

## 2. Cấu trúc bộ Kit theo dõi
1. [SPEC_AND_DECISIONS.md](./docs/SPEC_AND_DECISIONS.md): Tổng hợp toàn bộ đặc tả từ đề bài, kiến thức từ slide giảng viên và các quyết định kỹ thuật đã chốt (Bắt buộc & Bonus).
2. [PROGRESS_TRACKER.md](./docs/PROGRESS_TRACKER.md): Danh sách công việc (Checklist), trạng thái triển khai và nhật ký đối chiếu những gì đã implement so với đề bài.

## 3. Chiến lược Lưu trữ Kép & Quản lý Git (Đã chốt)
Để đảm bảo không bị lỗi sản phẩm nếu Docker gặp sự cố:
- Thiết kế **Storage Driver / Adapter Pattern** (chuyển đổi qua biến môi trường `STORAGE_TYPE=s3 | local`).
- **Nhánh chính (`main` / `feature/seaweedfs-s3`):** Dùng **SeaweedFS** chạy qua Docker (S3 Gateway) làm Object Storage + phân phối media.
- **Nhánh dự phòng (`fallback-local`):** Dùng **Local Filesystem** (đảm bảo giữ file sau khi restart web server).

## 4. Hướng dẫn chạy nhanh (Quick Start)

### Phương án 1: Dùng Docker (SeaweedFS S3 + PostgreSQL) — Ưu tiên
1. Mở **Docker Desktop** (đợi Docker khởi động xong).
2. Khởi chạy hạ tầng:
   ```bash
   docker compose up -d
   ```
3. Tạo bảng database lần đầu:
   ```bash
   npx prisma migrate dev --name init
   ```
4. Chạy web server:
   ```bash
   npm run dev
   ```
   Mở trình duyệt tại `http://localhost:3000`.

### Phương án 2: Fallback Local Filesystem (Nếu Docker gặp sự cố)
1. Trong file `.env`, đổi `STORAGE_DRIVER=s3` thành `STORAGE_DRIVER=local` (hoặc chuyển sang nhánh `git checkout fallback-local`).
2. Điền `DATABASE_URL` và `DIRECT_URL` bằng chuỗi PostgreSQL có sẵn (ví dụ Supabase hoặc PostgreSQL cài trên máy).
3. Chạy `npx prisma migrate dev --name init` rồi `npm run dev`.

### Chạy kiểm thử & Bộ file test mẫu
- Chạy test tự động: `npm test`
- Bộ file mẫu (JPEG, PNG, EXIF+GPS, file giả, file thiếu bytes, Pixel Bomb) đã được tạo sẵn tại `tests/fixtures_generated/`.

## 5. Hướng dẫn tiếp tục ở phiên làm việc mới (Handoff Note)
Nếu bắt đầu một cuộc hội thoại mới, chỉ cần yêu cầu AI:
> *"Đọc `README.md`, `docs/SPEC_AND_DECISIONS.md` và `docs/PROGRESS_TRACKER.md` để nắm toàn bộ yêu cầu và tiến độ hiện tại rồi tiếp tục làm."*
