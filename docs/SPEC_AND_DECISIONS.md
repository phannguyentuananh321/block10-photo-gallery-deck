# Đặc tả Kỹ thuật & Các Quyết định Đã Chốt

Tài liệu tổng hợp ngắn gọn toàn bộ yêu cầu của đề bài, kiến thức trong slide giảng viên và các quy ước đã thống nhất.

---

## TECH STACK & KIẾN TRÚC ĐÃ CHỐT (Quen thuộc từ dự án trước + Tối ưu cho đề mới)

- **Runtime & Framework:** Node.js (CommonJS) 18+ + **Express 4.x** (Kiến trúc MVC: `routes` $\rightarrow$ `controllers` $\rightarrow$ `services` $\rightarrow$ `prisma`).
- **View & UI:** **EJS 3.x** + `express-ejs-layouts` + **Tailwind CSS & DaisyUI** (Render HTML phía server cho Gallery, Trang chi tiết, Đăng nhập/Đăng ký, Quản lý ảnh).
- **Database & ORM:** **PostgreSQL** (Supabase hoặc Docker/Local) thông qua **Prisma 6.x** (`prisma/schema.prisma`, migrations).
- **Upload & Xử lý ảnh:**
  - **Upload:** **Multer (`memoryStorage`)** hoặc stream limiter + trang Upload dùng **`fetch` + `FormData`** (để browser tự tạo `boundary` và nhận response JSON từng `index` đúng yêu cầu slide).
  - **Xử lý ảnh:** **Sharp** (đọc metadata kiểm tra $\le 40\text{M}$ pixels trước khi decode toàn bộ, kiểm tra Magic Bytes, auto-orient EXIF, strip GPS, nén WebP, sinh tối đa 3 variants).
- **Lưu trữ (Dual Storage Driver):** **SeaweedFS (`@aws-sdk/client-s3`)** qua Docker (ưu tiên) + **Local Filesystem (`fs`)** làm fallback qua Git/`.env`.
- **Auth & Validation:** **Zod 3.x** (validate form), **`express-session` + `bcryptjs`** (Đăng ký/Đăng nhập & phân quyền chính chủ), **`method-override`** (hỗ trợ form HTML gửi `DELETE` qua `_method=DELETE` theo mô hình PRG).
- **Config & Test:** `dotenv`, `nodemon`, custom runner (`node tests/run-tests.js`).

---

## PHẦN A: YÊU CẦU BẮT BUỘC (ƯU TIÊN SỐ 1)

### 1. Giao thức Upload & Transport (Theo Slide)
- **Upload trọn gói (1–5 ảnh/request):** Dùng `POST` với `fetch` + `FormData`. Không tự set `Content-Type` để trình duyệt tự tạo header và body chứa `boundary` cho `multipart/form-data`.
- **Upload từng phần (Chunked / Resumable):** Hỗ trợ/nắm cơ chế dùng `PATCH` (cập nhật từng đoạn bytes theo offset).
- **Tải ảnh về hiển thị:** Dùng `GET`.

### 2. Hàng rào Kiểm duyệt & Bảo mật 4 Lớp
- **Tổng Request:** Tối đa **55 MiB** $\rightarrow$ Vượt ngưỡng ngắt kết nối ngay và trả về `HTTP 413`.
- **Số lượng file:** Từ **1 đến 5 file** mỗi request.
- **Dung lượng từng file:** Tối đa **10 MiB** $\rightarrow$ File vượt ngưỡng không được lưu; xử lý thành công một phần (*Partial Success*), trả kết quả theo từng `index`.
- **Nhận dạng chữ ký (Magic Bytes):** Đối chiếu chữ ký thật của **JPEG** hoặc **PNG** (chặn file text/mã độc đổi đuôi).
- **Giới hạn Pixel (Chống Pixel Bomb):** Tối đa **40 triệu pixel** $\rightarrow$ Decoder phải đọc header và từ chối **trước khi** giải mã toàn bộ vào RAM.
- **Giải mã an toàn:** Từ chối file ảnh hỏng / thiếu bytes cuối dù chữ ký ban đầu hợp lệ.

### 3. Chuẩn hóa & Xử lý Ảnh (Processing)
- **Chuẩn hóa hướng:** Tự động xoay đúng chiều theo **EXIF Orientation**.
- **Bảo vệ quyền riêng tư:** Xóa sạch thông tin **GPS trong EXIF** trước khi công bố.
- **Định dạng & Biến thể:** Nén sang **WebP**, sinh **tối đa 3 variants** (ví dụ: `thumb`, `medium`, `large`). *(Ghi chú: Slide có minh họa kỹ thuật cắt ngang gửi từng phần để tối ưu tốc độ hiển thị và chống tràn RAM).*

### 4. Lưu trữ & Dữ liệu (Storage & Database)
- **Storage Drivers:** Hỗ trợ **SeaweedFS (S3 API qua Docker)** làm bản chính và **Local Filesystem** làm bản fallback (giữ file bền vững sau khi restart web server).
- **Database Entities:**
  - `User`: `id`, `username`, `password_hash`.
  - `Photo`: `id`, `user_id`, `original_filename`, `mime_type`, `width`, `height`, `created_at`.
  - `PhotoVariant`: `id`, `photo_id`, `variant_type`, `storage_key`, `width`, `height`, `file_size`.
- **Quy tắc Storage Key:** Chỉ lưu `storage_key` tương đối trong DB, **tuyệt đối không lưu đường dẫn tuyệt đối**.
- **Rollback khi lỗi DB:** Nếu ghi file xong mà DB bị lỗi $\rightarrow$ Phải xóa file vừa ghi hoặc lưu key để dọn lại.
- **Xóa ảnh (Cascade):** Xóa khỏi Gallery $\rightarrow$ Dọn sạch metadata trong DB và xóa toàn bộ file vật lý liên quan trong kho.

### 5. Phân phối & Giao diện Web (Delivery & Auth)
- **Phân quyền (Access Control):**
  - Khách (Guest): Xem Gallery và trang chi tiết **không cần đăng nhập**.
  - Đăng tải (Upload): Bắt buộc **Đăng ký / Đăng nhập**.
  - Chỉnh sửa / Xóa: **Chỉ chủ sở hữu (`user_id`)** mới có quyền xóa ảnh của mình (Backend kiểm tra trả `401` / `403`, chống IDOR).
- **Gallery & DOM:**
  - Responsive, có trang chi tiết và thao tác xóa.
  - Thẻ `<img>` bắt buộc có đủ 6 thuộc tính: `srcset`, `sizes`, `width`, `height`, `loading`, `alt`.
- **Response Headers (GET media):** Trả đúng `Content-Type` (VD: `image/webp`) và `Cache-Control`.

### 6. Dữ liệu Kiểm thử & Bằng chứng Nộp
- **Bộ file test:** JPEG chuẩn, PNG chuẩn, ảnh có EXIF orientation, ảnh có GPS giả lập, file text đổi đuôi, file ảnh thiếu bytes cuối, file vượt 10 MiB / 55 MiB / 40 triệu pixel.
- **Bằng chứng cần lưu:** Ảnh chụp Network (`multipart`, response từng index, `GET media` tải đúng variant + headers), truy vấn DB (`Photo`, `PhotoVariant`, `storage_key`), test file lỗi/vượt ngưỡng, test restart server, test rollback dọn file, file config mẫu (không chứa secret thật).

---

## PHẦN B: MỤC BONUS (LÀM SAU KHI XONG PHẦN BẮT BUỘC)
- **Chỉnh sửa ảnh:** Crop, Xoay (`0`, `90`, `180`, `270` độ), Lật ngang (`boolean`), Khôi phục từ bản gốc đã chuẩn hóa (không làm trên variant đã nén, không giữ EXIF).
- **Versioning:** Tạo bộ file mới dưới tiền tố `photos/p01/v2/`, thêm metadata `PhotoVariant`, cập nhật `currentVersion`, dọn bản cũ theo thời hạn ghi trong README.
