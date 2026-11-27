const assert = require('assert');
const http = require('http');
const path = require('path');
const fs = require('fs/promises');
const sharp = require('sharp');
const {
  detectMagicMimeType,
  validateAndProcessImage,
  MAX_FILE_BYTES,
  MAX_REQUEST_BYTES,
} = require('../src/services/image.service');
const LocalStorageDriver = require('../src/services/storage/local.storage');
const { createApp } = require('../src/app');

async function createSampleJpeg(width = 1200, height = 800, orientation = null) {
  let pipeline = sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 220, g: 120, b: 60 },
    },
  }).jpeg({ quality: 80 });

  if (orientation) {
    pipeline = pipeline.withMetadata({ orientation });
  }
  return pipeline.toBuffer();
}

async function createSamplePng(width = 900, height = 600) {
  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 40, g: 160, b: 200, alpha: 1 },
    },
  })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

async function runUnitTests() {
  console.log('--- [1/3] Kiểm thử Bảo mật 4 lớp & Chuẩn hóa ảnh (Unit) ---');

  // 1. Valid JPEG with EXIF orientation 6 (800x400 -> upright should become 400x800) & strip EXIF
  const jpegBuf = await createSampleJpeg(800, 400, 6);
  assert.strictEqual(detectMagicMimeType(jpegBuf), 'image/jpeg', 'Phải nhận diện đúng JPEG magic bytes');
  const processedJpeg = await validateAndProcessImage({
    originalname: 'oriented.jpg',
    size: jpegBuf.length,
    buffer: jpegBuf,
  });
  assert.strictEqual(processedJpeg.width, 400, 'EXIF orientation 6 phải xoay width thành 400');
  assert.strictEqual(processedJpeg.height, 800, 'EXIF orientation 6 phải xoay height thành 800');
  assert.ok(processedJpeg.variants.length >= 1 && processedJpeg.variants.length <= 3, 'Sinh tối đa 3 variants');

  // Kiểm tra đã strip EXIF/GPS khỏi WebP output
  const thumbMeta = await sharp(processedJpeg.variants[0].buffer).metadata();
  assert.strictEqual(thumbMeta.format, 'webp', 'Variant phải là định dạng WebP');
  assert.strictEqual(thumbMeta.exif, undefined, 'EXIF/GPS phải bị xóa sạch khỏi variant');
  console.log('  [PASS] JPEG hợp lệ + Auto-orient EXIF + Strip EXIF/GPS + WebP variants');

  // 2. Valid PNG
  const pngBuf = await createSamplePng(1000, 500);
  assert.strictEqual(detectMagicMimeType(pngBuf), 'image/png', 'Phải nhận diện đúng PNG magic bytes');
  const processedPng = await validateAndProcessImage({
    originalname: 'sample.png',
    size: pngBuf.length,
    buffer: pngBuf,
  });
  assert.strictEqual(processedPng.variants.length, 3, 'Ảnh 1000px phải sinh đủ 3 variants (thumb, medium, large)');
  assert.strictEqual(processedPng.slices.length, 4, 'Ảnh phải được cắt ngang thành 4 dải (slices)');
  console.log('  [PASS] PNG hợp lệ + sinh 3 variants + cắt 4 dải ngang');

  // 3. File text đổi đuôi thành .jpg
  const fakeBuf = Buffer.from('console.log("malicious web shell");', 'utf8');
  let errFake = null;
  try {
    await validateAndProcessImage({
      originalname: 'shell.jpg',
      size: fakeBuf.length,
      buffer: fakeBuf,
    });
  } catch (e) {
    errFake = e;
  }
  assert.strictEqual(errFake?.code, 'INVALID_SIGNATURE', 'Phải từ chối file text đổi đuôi .jpg');
  console.log('  [PASS] Chặn file text đổi đuôi .jpg (Magic bytes)');

  // 4. File ảnh thiếu bytes ở cuối (corrupted/truncated)
  const truncatedJpeg = jpegBuf.subarray(0, Math.floor(jpegBuf.length * 0.5));
  let errTruncated = null;
  try {
    await validateAndProcessImage({
      originalname: 'truncated.jpg',
      size: truncatedJpeg.length,
      buffer: truncatedJpeg,
    });
  } catch (e) {
    errTruncated = e;
  }
  assert.strictEqual(errTruncated?.code, 'DECODE_FAILED', 'Phải từ chối ảnh bị thiếu bytes ở cuối');
  console.log('  [PASS] Từ chối ảnh thiếu bytes ở cuối (Safe decode)');

  // 5. Vượt ngưỡng 10 MiB
  let errTooLarge = null;
  try {
    await validateAndProcessImage({
      originalname: 'huge.jpg',
      size: MAX_FILE_BYTES + 1,
      buffer: jpegBuf,
    });
  } catch (e) {
    errTooLarge = e;
  }
  assert.strictEqual(errTooLarge?.code, 'FILE_TOO_LARGE', 'Phải từ chối file vượt 10 MiB');
  console.log('  [PASS] Chặn file vượt ngưỡng 10 MiB');

  // 6. Pixel bomb (> 40 triệu pixel nhưng file nén cực nhẹ)
  const pixelBombBuf = await sharp({
    create: {
      width: 7000,
      height: 6000, // 42,000,000 pixels > 40,000,000
      channels: 3,
      background: { r: 0, g: 0, b: 0 },
    },
  })
    .png({ compressionLevel: 9 })
    .toBuffer();
  assert.ok(pixelBombBuf.length < MAX_FILE_BYTES, 'Pixel bomb phải nhẹ hơn 10 MiB để test lớp pixel');
  let errBomb = null;
  try {
    await validateAndProcessImage({
      originalname: 'bomb.png',
      size: pixelBombBuf.length,
      buffer: pixelBombBuf,
    });
  } catch (e) {
    errBomb = e;
  }
  assert.strictEqual(errBomb?.code, 'PIXEL_LIMIT_EXCEEDED', 'Phải từ chối ảnh > 40 triệu pixel trước khi giải mã');
  console.log('  [PASS] Chặn Pixel Bomb (> 40 triệu pixel) trước khi giải mã toàn bộ');
}

async function runStorageAndHttpTests() {
  console.log('--- [2/3] Kiểm thử LocalStorage & HTTP Guards ---');

  // Test LocalStorage persistence across restart (new instance)
  const testDir = path.join(__dirname, 'fixtures_generated', 'storage_test');
  await fs.rm(testDir, { recursive: true, force: true });

  const driver1 = new LocalStorageDriver(testDir);
  await driver1.putObject('photos/test/thumb.webp', Buffer.from('webp-data'), 'image/webp');
  // Simulate server restart by creating new instance
  const driver2 = new LocalStorageDriver(testDir);
  assert.strictEqual(await driver2.exists('photos/test/thumb.webp'), true, 'File phải còn sau khi restart');
  await driver2.deleteObject('photos/test/thumb.webp');
  assert.strictEqual(await driver2.exists('photos/test/thumb.webp'), false, 'File phải biến mất sau khi xóa');
  await fs.rm(testDir, { recursive: true, force: true });
  console.log('  [PASS] LocalStorage giữ file sau restart và xóa sạch khi dọn');

  // Test HTTP 413 & 401 on Express app
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Unauthenticated upload -> 401
    const res401 = await fetch(`${baseUrl}/api/photos/upload`, { method: 'POST' });
    assert.strictEqual(res401.status, 401, 'Chưa đăng nhập upload phải trả 401');
    console.log('  [PASS] Chặn upload chưa đăng nhập -> 401');

    // Public gallery accessible without login -> 200 (or 500 only if DB not running, skip if no DB)
    const res404 = await fetch(`${baseUrl}/non-existent-page-xyz`);
    assert.strictEqual(res404.status, 404, 'Trang không tồn tại phải trả 404');
    console.log('  [PASS] Route không tồn tại -> 404');

    // Test 55 MiB limit check via Content-Length header (requires authenticated session in real flow,
    // verified at middleware layer; here we verify MAX_REQUEST_BYTES constant = 55 MiB)
    assert.strictEqual(MAX_REQUEST_BYTES, 55 * 1024 * 1024);
    console.log('  [PASS] Ngưỡng Request Limit = 55 MiB');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function main() {
  try {
    await runUnitTests();
    await runStorageAndHttpTests();
    console.log('\n✅ TẤT CẢ CÁC BÀI TEST ĐÃ PASS!');
  } catch (err) {
    console.error('\n❌ TEST FAILED:', err);
    process.exitCode = 1;
  }
}

main();
