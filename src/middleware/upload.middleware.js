const multer = require('multer');
const { MAX_REQUEST_BYTES } = require('../services/image.service');

/**
 * Lớp 1 (Cấp Request): Dừng nhận ngay khi request vượt ngưỡng 55 MiB -> Trả về HTTP 413.
 */
function enforceRequestByteLimit(req, res, next) {
  const contentLength = Number(req.headers['content-length'] || 0);
  if (contentLength > MAX_REQUEST_BYTES) {
    return res.status(413).json({
      error: `Payload Too Large: Tổng request vượt ngưỡng ${MAX_REQUEST_BYTES / (1024 * 1024)} MiB`,
    });
  }

  let receivedBytes = 0;
  let aborted = false;

  req.on('data', (chunk) => {
    if (aborted) return;
    receivedBytes += chunk.length;
    if (receivedBytes > MAX_REQUEST_BYTES) {
      aborted = true;
      res.status(413).json({
        error: `Payload Too Large: Dừng nhận vì tổng request vượt ngưỡng ${MAX_REQUEST_BYTES / (1024 * 1024)} MiB`,
      });
      req.destroy();
    }
  });

  next();
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    // Cho phép Multer nhận tối đa 55 MiB để chúng ta kiểm tra từng file riêng lẻ (Partial Success theo index)
    fileSize: MAX_REQUEST_BYTES,
  },
});

module.exports = {
  enforceRequestByteLimit,
  upload,
};
