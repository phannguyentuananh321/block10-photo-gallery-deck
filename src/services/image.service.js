const crypto = require('crypto');
const sharp = require('sharp');

const MAX_FILES_PER_REQUEST = 5;
const MIN_FILES_PER_REQUEST = 1;
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MiB
const MAX_REQUEST_BYTES = 55 * 1024 * 1024; // 55 MiB
const MAX_PIXELS = 40_000_000; // 40 triệu pixel

const VARIANT_SPECS = [
  { type: 'thumb', maxWidth: 320, quality: 80 },
  { type: 'medium', maxWidth: 800, quality: 82 },
  { type: 'large', maxWidth: 1600, quality: 85 },
];

/**
 * Lớp 2: Nhận dạng chữ ký file (Magic Bytes) cho JPEG hoặc PNG.
 * Không tin tưởng phần mở rộng (.jpg/.png) hay Content-Type từ client.
 */
function detectMagicMimeType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  return null;
}

/**
 * Kiểm duyệt 4 lớp + Chuẩn hóa (Auto-orient, Strip EXIF/GPS) + Sinh tối đa 3 WebP variants.
 */
async function validateAndProcessImage(file) {
  // Lớp 1: Giới hạn bytes mỗi file (<= 10 MiB)
  if (file.size > MAX_FILE_BYTES) {
    const err = new Error(`File vượt quá giới hạn 10 MiB (${(file.size / (1024 * 1024)).toFixed(2)} MiB)`);
    err.code = 'FILE_TOO_LARGE';
    throw err;
  }

  // Lớp 2: Kiểm tra Magic Bytes
  const detectedMime = detectMagicMimeType(file.buffer);
  if (!detectedMime) {
    const err = new Error('Chữ ký file không hợp lệ (chỉ chấp nhận JPEG hoặc PNG thật)');
    err.code = 'INVALID_SIGNATURE';
    throw err;
  }

  // Lớp 3: Kiểm tra số pixel từ header TRƯỚC KHI giải mã toàn bộ
  let headerMeta;
  try {
    headerMeta = await sharp(file.buffer, { limitInputPixels: false }).metadata();
  } catch {
    const err = new Error('Không thể đọc metadata ảnh hoặc file bị hỏng');
    err.code = 'CORRUPTED_HEADER';
    throw err;
  }

  if (!headerMeta || !headerMeta.width || !headerMeta.height) {
    const err = new Error('Ảnh thiếu thông tin kích thước hợp lệ');
    err.code = 'INVALID_DIMENSIONS';
    throw err;
  }

  const totalPixels = headerMeta.width * headerMeta.height;
  if (totalPixels > MAX_PIXELS) {
    const err = new Error(
      `Số pixel vượt ngưỡng 40 triệu (${totalPixels.toLocaleString('en-US')} pixels). Từ chối trước khi giải mã.`
    );
    err.code = 'PIXEL_LIMIT_EXCEEDED';
    throw err;
  }

  // Lớp 4: Giải mã toàn bộ với failOn: 'error' để từ chối ảnh hỏng/thiếu bytes ở cuối
  // Đồng thời .rotate() chuẩn hóa EXIF orientation và xuất WebP không kèm withMetadata() để xóa sạch GPS/EXIF.
  let normalized;
  try {
    normalized = await sharp(file.buffer, {
      failOn: 'error',
      limitInputPixels: MAX_PIXELS,
    })
      .rotate()
      .webp({ quality: 90 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    const err = new Error('Giải mã thất bại: ảnh bị hỏng hoặc thiếu bytes dữ liệu');
    err.code = 'DECODE_FAILED';
    throw err;
  }

  const photoUuid = crypto.randomUUID();
  const baseWidth = normalized.info.width;
  const baseHeight = normalized.info.height;

  // Sinh tối đa 3 variants (thumb, medium, large) dựa trên kích thước chuẩn hóa
  const variants = [];
  for (const spec of VARIANT_SPECS) {
    // Luôn tạo thumb; chỉ tạo medium nếu ảnh rộng > 320; chỉ tạo large nếu ảnh rộng > 800
    if (spec.type === 'medium' && baseWidth <= 320) continue;
    if (spec.type === 'large' && baseWidth <= 800) continue;

    const result = await sharp(normalized.data)
      .resize({
        width: spec.maxWidth,
        withoutEnlargement: true,
      })
      .webp({ quality: spec.quality })
      .toBuffer({ resolveWithObject: true });

    variants.push({
      variantType: spec.type,
      storageKey: `photos/${photoUuid}/${spec.type}.webp`,
      mimeType: 'image/webp',
      width: result.info.width,
      height: result.info.height,
      fileSize: result.data.length,
      buffer: result.data,
    });
  }

  // Cắt ngang thành 4 dải (Horizontal Slices) để hỗ trợ tải từng phần từ trên xuống
  const slices = [];
  const sliceCount = 4;
  if (baseHeight >= sliceCount) {
    const sliceBaseHeight = Math.floor(baseHeight / sliceCount);
    for (let i = 0; i < sliceCount; i++) {
      const top = i * sliceBaseHeight;
      const height = i === sliceCount - 1 ? baseHeight - top : sliceBaseHeight;
      const sliceResult = await sharp(normalized.data)
        .extract({ left: 0, top, width: baseWidth, height })
        .webp({ quality: 82 })
        .toBuffer({ resolveWithObject: true });

      slices.push({
        sliceIndex: i,
        storageKey: `photos/${photoUuid}/slices/slice_${i}.webp`,
        mimeType: 'image/webp',
        width: sliceResult.info.width,
        height: sliceResult.info.height,
        fileSize: sliceResult.data.length,
        buffer: sliceResult.data,
      });
    }
  }

  return {
    detectedMime,
    width: baseWidth,
    height: baseHeight,
    variants,
    slices,
  };
}

module.exports = {
  MAX_FILES_PER_REQUEST,
  MIN_FILES_PER_REQUEST,
  MAX_FILE_BYTES,
  MAX_REQUEST_BYTES,
  MAX_PIXELS,
  detectMagicMimeType,
  validateAndProcessImage,
};
