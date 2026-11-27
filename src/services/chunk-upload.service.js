const crypto = require('crypto');
const { MAX_FILE_BYTES } = require('./image.service');
const { processAndSaveUploadBatch } = require('./photo.service');

const CHUNK_SIZE = 512 * 1024; // 512 KiB mỗi mảnh PATCH
const uploadSessions = new Map();

function initChunkUpload({ userId, filename, totalSize, altText }) {
  const size = Number(totalSize);
  if (!filename || !Number.isInteger(size) || size <= 0) {
    const err = new Error('Thông tin file không hợp lệ');
    err.status = 400;
    throw err;
  }

  if (size > MAX_FILE_BYTES) {
    const err = new Error(`File vượt quá giới hạn 10 MiB (${(size / (1024 * 1024)).toFixed(2)} MiB)`);
    err.status = 413;
    throw err;
  }

  const uploadId = crypto.randomUUID();
  uploadSessions.set(uploadId, {
    userId,
    filename,
    altText: altText || '',
    totalSize: size,
    receivedBytes: 0,
    chunks: [],
    createdAt: Date.now(),
  });

  return { uploadId, chunkSize: CHUNK_SIZE, totalSize: size };
}

async function appendChunk({ uploadId, userId, offset, chunkBuffer }) {
  const session = uploadSessions.get(uploadId);
  if (!session) {
    const err = new Error('Phiên upload không tồn tại hoặc đã hết hạn');
    err.status = 404;
    throw err;
  }

  if (session.userId !== userId) {
    const err = new Error('Forbidden: Không có quyền ghi vào phiên upload này');
    err.status = 403;
    throw err;
  }

  if (offset !== session.receivedBytes) {
    const err = new Error(`Sai Upload-Offset (kỳ vọng ${session.receivedBytes}, nhận được ${offset})`);
    err.status = 409;
    throw err;
  }

  if (session.receivedBytes + chunkBuffer.length > session.totalSize || session.receivedBytes + chunkBuffer.length > MAX_FILE_BYTES) {
    uploadSessions.delete(uploadId);
    const err = new Error('Dữ liệu vượt quá kích thước khai báo hoặc ngưỡng 10 MiB');
    err.status = 413;
    throw err;
  }

  session.chunks.push(chunkBuffer);
  session.receivedBytes += chunkBuffer.length;

  if (session.receivedBytes < session.totalSize) {
    return {
      completed: false,
      uploadId,
      receivedBytes: session.receivedBytes,
      totalSize: session.totalSize,
    };
  }

  // Đã nhận đủ 100% các mảnh -> Ghép lại và chạy qua pipeline 4 lớp + WebP + Variants + Slices
  const fullBuffer = Buffer.concat(session.chunks);
  uploadSessions.delete(uploadId);

  const results = await processAndSaveUploadBatch(
    userId,
    [{ originalname: session.filename, size: fullBuffer.length, buffer: fullBuffer }],
    [session.altText]
  );

  return {
    completed: true,
    uploadId,
    receivedBytes: fullBuffer.length,
    totalSize: session.totalSize,
    result: results[0],
  };
}

module.exports = {
  CHUNK_SIZE,
  initChunkUpload,
  appendChunk,
};
