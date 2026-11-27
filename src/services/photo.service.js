const prisma = require('../lib/prisma');
const { getStorageDriver } = require('./storage');
const { validateAndProcessImage } = require('./image.service');

/**
 * Xử lý danh sách file upload (1..5 files), trả kết quả riêng cho từng index.
 * Có cơ chế Rollback xóa file khỏi kho nếu ghi DB thất bại sau khi đã ghi file.
 */
async function processAndSaveUploadBatch(userId, files, altTexts = []) {
  const storage = getStorageDriver();
  const results = [];

  for (let index = 0; index < files.length; index++) {
    const file = files[index];
    const altText =
      (Array.isArray(altTexts) ? altTexts[index] : altTexts)?.trim() ||
      file.originalname.replace(/\.[^.]+$/, '') ||
      'Uploaded photo';

    const uploadedKeys = [];
    try {
      const processed = await validateAndProcessImage(file);

      // Ghi các variants và các dải ngang (slices) vào kho (SeaweedFS hoặc Local)
      for (const variant of processed.variants) {
        await storage.putObject(variant.storageKey, variant.buffer, variant.mimeType);
        uploadedKeys.push(variant.storageKey);
      }
      for (const slice of processed.slices || []) {
        await storage.putObject(slice.storageKey, slice.buffer, slice.mimeType);
        uploadedKeys.push(slice.storageKey);
      }

      // Ghi metadata vào PostgreSQL (chỉ lưu storageKey tương đối)
      const createdPhoto = await prisma.photo.create({
        data: {
          userId,
          originalFilename: file.originalname,
          altText,
          mimeType: processed.detectedMime,
          width: processed.width,
          height: processed.height,
          variants: {
            create: processed.variants.map((v) => ({
              variantType: v.variantType,
              storageKey: v.storageKey,
              mimeType: v.mimeType,
              width: v.width,
              height: v.height,
              fileSize: v.fileSize,
            })),
          },
        },
        include: {
          variants: true,
        },
      });

      results.push({
        index,
        originalFilename: file.originalname,
        status: 'success',
        photoId: createdPhoto.id,
        variants: createdPhoto.variants.map((v) => ({
          variantType: v.variantType,
          storageKey: v.storageKey,
          width: v.width,
          height: v.height,
          fileSize: v.fileSize,
        })),
      });
    } catch (err) {
      // Rollback: Nếu đã ghi file vào kho nhưng DB lỗi (hoặc bước sau lỗi), dọn sạch file mới tạo
      if (uploadedKeys.length > 0) {
        await Promise.allSettled(uploadedKeys.map((key) => storage.deleteObject(key)));
      }

      results.push({
        index,
        originalFilename: file.originalname,
        status: 'error',
        code: err.code || 'PROCESSING_ERROR',
        error: err.message || 'Lỗi xử lý ảnh',
      });
    }
  }

  return results;
}

async function listPhotos(filterUserId = null) {
  const where = filterUserId ? { userId: Number(filterUserId) } : {};
  return prisma.photo.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      user: { select: { id: true, username: true } },
      variants: { orderBy: { width: 'asc' } },
    },
  });
}

async function getPhotoById(photoId) {
  const id = Number(photoId);
  if (!Number.isInteger(id) || id <= 0) return null;

  return prisma.photo.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, username: true } },
      variants: { orderBy: { width: 'asc' } },
    },
  });
}

/**
 * Xóa ảnh khỏi gallery: Kiểm tra chính chủ -> Dọn file vật lý trong kho -> Dọn metadata trong DB.
 */
async function deletePhotoByOwner(photoId, requesterUserId) {
  const photo = await getPhotoById(photoId);
  if (!photo) {
    const err = new Error('Không tìm thấy ảnh');
    err.status = 404;
    throw err;
  }

  if (photo.userId !== requesterUserId) {
    const err = new Error('Forbidden: Bạn không có quyền xóa ảnh của người khác');
    err.status = 403;
    throw err;
  }

  const storage = getStorageDriver();
  const keysToDelete = photo.variants.map((v) => v.storageKey);
  if (photo.variants.length > 0) {
    const prefix = photo.variants[0].storageKey.split('/').slice(0, 2).join('/');
    for (let i = 0; i < 4; i++) {
      keysToDelete.push(`${prefix}/slices/slice_${i}.webp`);
    }
  }
  await Promise.all(keysToDelete.map((key) => storage.deleteObject(key)));

  await prisma.photo.delete({ where: { id: photo.id } });
  return photo;
}

module.exports = {
  processAndSaveUploadBatch,
  listPhotos,
  getPhotoById,
  deletePhotoByOwner,
};
