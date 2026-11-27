const assert = require('assert');
const fs = require('fs/promises');
const path = require('path');
const sharp = require('sharp');
const prisma = require('../src/lib/prisma');
const { getStorageDriver } = require('../src/services/storage');
const photoService = require('../src/services/photo.service');

const BASE_URL = 'http://localhost:3000';
const FIXTURES_DIR = path.join(__dirname, 'fixtures_generated');

async function runAcceptance() {
  const storage = getStorageDriver();
  const testUsername = `e2e_accept_${Date.now()}`;
  const testPassword = 'password123';
  const createdPhotoIds = [];

  console.log('=== BẮT ĐẦU NGHIỆM THU END-TO-END TRÊN SERVER THẬT ===\n');

  // 1. Đăng ký tài khoản test và lấy session cookie
  const regRes = await fetch(`${BASE_URL}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: testUsername, password: testPassword }),
    redirect: 'manual',
  });
  assert.strictEqual(regRes.status, 303, 'Đăng ký phải redirect 303');
  const setCookie = regRes.headers.get('set-cookie');
  assert.ok(setCookie, 'Phải có session cookie');
  const cookie = setCookie.split(';')[0];
  console.log(`[PASS] 1. Auth: Đăng ký user ${testUsername} thành công`);

  // 2. Upload JPEG và PNG -> Có Photo và PhotoVariant + StorageKey tương đối
  const jpgBuf = await fs.readFile(path.join(FIXTURES_DIR, '01-valid-sample.jpg'));
  const pngBuf = await fs.readFile(path.join(FIXTURES_DIR, '02-valid-sample.png'));

  const form1 = new FormData();
  form1.append('photos', new Blob([jpgBuf], { type: 'image/jpeg' }), '01-valid-sample.jpg');
  form1.append('photos', new Blob([pngBuf], { type: 'image/png' }), '02-valid-sample.png');

  const up1 = await fetch(`${BASE_URL}/api/photos/upload`, {
    method: 'POST',
    headers: { Cookie: cookie },
    body: form1,
  });
  const data1 = await up1.json();
  assert.strictEqual(up1.status, 200);
  assert.strictEqual(data1.successCount, 2);
  for (const r of data1.results) {
    createdPhotoIds.push(r.photoId);
    assert.ok(r.variants.length >= 1 && r.variants.length <= 3, 'Tối đa 3 variants');
    for (const v of r.variants) {
      assert.ok(!v.storageKey.startsWith('/') && !v.storageKey.includes('http'), 'Chỉ lưu storageKey tương đối');
      assert.strictEqual(await storage.exists(v.storageKey), true, `File ${v.storageKey} phải tồn tại trên SeaweedFS`);
    }
  }
  console.log(`[PASS] 2. Upload JPEG & PNG: Đã tạo Photo + <= 3 PhotoVariant, storageKey tương đối, tồn tại trên SeaweedFS`);

  // 3. Trộn file hợp lệ + file giả + thiếu bytes + pixel bomb
  const fakeBuf = await fs.readFile(path.join(FIXTURES_DIR, '04-fake-text-as-image.jpg'));
  const truncBuf = await fs.readFile(path.join(FIXTURES_DIR, '05-truncated-corrupted.jpg'));
  const bombBuf = await fs.readFile(path.join(FIXTURES_DIR, '06-pixel-bomb-42mpx.png'));

  const form2 = new FormData();
  form2.append('photos', new Blob([jpgBuf], { type: 'image/jpeg' }), '01-valid-sample.jpg');
  form2.append('photos', new Blob([fakeBuf], { type: 'image/jpeg' }), '04-fake-text-as-image.jpg');
  form2.append('photos', new Blob([truncBuf], { type: 'image/jpeg' }), '05-truncated-corrupted.jpg');
  form2.append('photos', new Blob([bombBuf], { type: 'image/png' }), '06-pixel-bomb-42mpx.png');

  const up2 = await fetch(`${BASE_URL}/api/photos/upload`, {
    method: 'POST',
    headers: { Cookie: cookie },
    body: form2,
  });
  const data2 = await up2.json();
  assert.strictEqual(up2.status, 200);
  assert.strictEqual(data2.successCount, 1);
  assert.strictEqual(data2.failedCount, 3);
  assert.strictEqual(data2.results[0].status, 'success');
  assert.strictEqual(data2.results[1].code, 'INVALID_SIGNATURE');
  assert.strictEqual(data2.results[2].code, 'DECODE_FAILED');
  assert.strictEqual(data2.results[3].code, 'PIXEL_LIMIT_EXCEEDED');
  createdPhotoIds.push(data2.results[0].photoId);
  console.log(`[PASS] 3. Trộn file hợp lệ & giả/lỗi/Pixel Bomb: Chỉ file hợp lệ được lưu, response đúng theo từng index`);

  // 4. Test ngưỡng tổng request > 55 MiB -> HTTP 413
  const res413 = await fetch(`${BASE_URL}/api/photos/upload`, {
    method: 'POST',
    headers: {
      Cookie: cookie,
      'Content-Length': String(56 * 1024 * 1024),
    },
    body: 'dummy',
  }).catch(() => null);
  // Note: fetch ignores manual Content-Length override on Node undici; test via raw http instead
  const http = require('http');
  const status413 = await new Promise((resolve, reject) => {
    const req = http.request(
      `${BASE_URL}/api/photos/upload`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Length': String(56 * 1024 * 1024) },
      },
      (res) => resolve(res.statusCode)
    );
    req.on('error', reject);
    req.write('x');
    req.end();
  });
  assert.strictEqual(status413, 413, 'Tổng request > 55 MiB phải trả 413');
  console.log(`[PASS] 4. Ngưỡng tổng request > 55 MiB: Server trả HTTP 413`);

  // 5. Upload ảnh có EXIF Orientation 6 + GPS giả lập -> Kiểm tra hướng đúng & mất sạch GPS
  const exifBuf = await fs.readFile(path.join(FIXTURES_DIR, '03-exif-oriented-with-gps.jpg'));
  const form3 = new FormData();
  form3.append('photos', new Blob([exifBuf], { type: 'image/jpeg' }), '03-exif-oriented-with-gps.jpg');
  const up3 = await fetch(`${BASE_URL}/api/photos/upload`, {
    method: 'POST',
    headers: { Cookie: cookie },
    body: form3,
  });
  const data3 = await up3.json();
  const exifPhotoId = data3.results[0].photoId;
  createdPhotoIds.push(exifPhotoId);

  const firstVariantKey = data3.results[0].variants[0].storageKey;
  const mediaRes = await fetch(`${BASE_URL}/media/${firstVariantKey}`);
  assert.strictEqual(mediaRes.status, 200);
  assert.strictEqual(mediaRes.headers.get('content-type'), 'image/webp');
  assert.ok(mediaRes.headers.get('cache-control')?.includes('max-age='), 'Phải có Cache-Control');

  const mediaBuf = Buffer.from(await mediaRes.arrayBuffer());
  const mediaMeta = await sharp(mediaBuf).metadata();
  assert.strictEqual(mediaMeta.format, 'webp');
  assert.strictEqual(mediaMeta.exif, undefined, 'EXIF/GPS phải bị xóa sạch');
  assert.ok(mediaMeta.height > mediaMeta.width, 'Ảnh orientation 6 (900x600) sau chuẩn hóa phải đứng dọc (height > width)');
  console.log(`[PASS] 5. EXIF Orientation & Strip GPS + Headers (Content-Type: image/webp, Cache-Control)`);

  // 6. Kiểm tra DOM trang Gallery có đủ srcset, sizes, width, height, loading, alt
  const galleryRes = await fetch(`${BASE_URL}/photos`);
  const html = await galleryRes.text();
  for (const attr of ['srcset=', 'sizes=', 'width=', 'height=', 'loading="lazy"', 'alt=']) {
    assert.ok(html.includes(attr), `DOM Gallery thiếu thuộc tính ${attr}`);
  }
  console.log(`[PASS] 6. DOM Gallery có đủ 6 thuộc tính: srcset, sizes, width, height, loading, alt`);

  // 7. Test DB lỗi sau khi ghi file -> Rollback xóa sạch file khỏi SeaweedFS
  const origCreate = prisma.photo.create;
  let capturedKeyBeforeFail = null;
  const origPut = storage.putObject.bind(storage);
  storage.putObject = async (k, b, c) => {
    if (!capturedKeyBeforeFail) capturedKeyBeforeFail = k;
    return origPut(k, b, c);
  };
  prisma.photo.create = async () => {
    throw new Error('Simulated DB crash');
  };
  const userRow = await prisma.user.findUnique({ where: { username: testUsername } });
  const rollbackRes = await photoService.processAndSaveUploadBatch(
    userRow.id,
    [{ originalname: 'rollback.jpg', size: jpgBuf.length, buffer: jpgBuf }],
    ['rollback test']
  );
  prisma.photo.create = origCreate;
  storage.putObject = origPut;

  assert.strictEqual(rollbackRes[0].status, 'error');
  assert.ok(capturedKeyBeforeFail, 'Phải đã ghi file trước khi DB lỗi');
  assert.strictEqual(await storage.exists(capturedKeyBeforeFail), false, 'File mới ghi phải bị xóa sạch khi DB lỗi');
  console.log(`[PASS] 7. DB lỗi sau khi ghi file -> Rollback xóa sạch file khỏi SeaweedFS`);

  // 8. Test Xóa ảnh khỏi Gallery -> Dọn sạch DB và SeaweedFS
  for (const pid of createdPhotoIds) {
    const dbVariants = await prisma.photoVariant.findMany({ where: { photoId: pid } });
    const delRes = await fetch(`${BASE_URL}/photos/${pid}?_method=DELETE`, {
      method: 'POST',
      headers: { Cookie: cookie },
      redirect: 'manual',
    });
    assert.strictEqual(delRes.status, 303, 'Xóa ảnh phải redirect 303');
    const dbAfter = await prisma.photo.findUnique({ where: { id: pid } });
    assert.strictEqual(dbAfter, null, 'Bản ghi Photo phải bị xóa khỏi DB');
    for (const v of dbVariants) {
      assert.strictEqual(await storage.exists(v.storageKey), false, `Kho không được còn file ${v.storageKey}`);
    }
  }
  console.log(`[PASS] 8. Xóa ảnh khỏi Gallery -> Đã dọn sạch bản ghi DB và file trong kho SeaweedFS`);

  // Dọn user test
  await prisma.user.delete({ where: { username: testUsername } });
  await prisma.$disconnect();
  console.log('\n🎉 TẤT CẢ 8/8 TIÊU CHÍ NGHIỆM THU ĐỀU ĐẠT CHUẨN 100%!');
}

runAcceptance().catch(async (err) => {
  console.error('❌ NGHIỆM THU THẤT BẠI:', err);
  await prisma.$disconnect();
  process.exitCode = 1;
});
