const fs = require('fs/promises');
const path = require('path');
const sharp = require('sharp');

const OUT_DIR = path.join(__dirname, 'fixtures_generated');

async function generateFixtures() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  // 1. Valid JPEG
  const validJpg = await sharp({
    create: { width: 1200, height: 800, channels: 3, background: { r: 60, g: 130, b: 200 } },
  })
    .jpeg({ quality: 85 })
    .toBuffer();
  await fs.writeFile(path.join(OUT_DIR, '01-valid-sample.jpg'), validJpg);

  // 2. Valid PNG
  const validPng = await sharp({
    create: { width: 1000, height: 700, channels: 4, background: { r: 230, g: 95, b: 70, alpha: 1 } },
  })
    .png()
    .toBuffer();
  await fs.writeFile(path.join(OUT_DIR, '02-valid-sample.png'), validPng);

  // 3. EXIF Orientation 6 + Fake GPS Metadata
  const exifJpg = await sharp({
    create: { width: 900, height: 600, channels: 3, background: { r: 50, g: 180, b: 100 } },
  })
    .jpeg({ quality: 85 })
    .withMetadata({
      orientation: 6,
      exif: {
        IFD0: { Make: 'TestCamera', Model: 'DemoPhone' },
        GPS: {
          GPSLatitudeRef: 'N',
          GPSLatitude: '10/1 46/1 12/1',
          GPSLongitudeRef: 'E',
          GPSLongitude: '106/1 41/1 30/1',
        },
      },
    })
    .toBuffer();
  await fs.writeFile(path.join(OUT_DIR, '03-exif-oriented-with-gps.jpg'), exifJpg);

  // 4. Fake text file disguised as .jpg
  await fs.writeFile(
    path.join(OUT_DIR, '04-fake-text-as-image.jpg'),
    'This is a plain text file pretending to be a JPEG image.\n'
  );

  // 5. Truncated JPEG (missing bytes at end)
  await fs.writeFile(
    path.join(OUT_DIR, '05-truncated-corrupted.jpg'),
    validJpg.subarray(0, Math.floor(validJpg.length * 0.4))
  );

  // 6. Pixel Bomb (> 40M pixels: 7000 x 6000 = 42,000,000 pixels)
  const bombPng = await sharp({
    create: { width: 7000, height: 6000, channels: 3, background: { r: 10, g: 10, b: 10 } },
  })
    .png({ compressionLevel: 9 })
    .toBuffer();
  await fs.writeFile(path.join(OUT_DIR, '06-pixel-bomb-42mpx.png'), bombPng);

  console.log(`✅ Đã tạo xong bộ file kiểm thử tại: ${OUT_DIR}`);
}

generateFixtures().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
