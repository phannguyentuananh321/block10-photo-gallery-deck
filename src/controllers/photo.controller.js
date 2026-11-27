const photoService = require('../services/photo.service');
const chunkUploadService = require('../services/chunk-upload.service');
const { getStorageDriver } = require('../services/storage');
const { MIN_FILES_PER_REQUEST, MAX_FILES_PER_REQUEST } = require('../services/image.service');

async function renderGallery(req, res, next) {
  try {
    const mineOnly = req.query.mine === '1' && req.session?.user;
    const photos = await photoService.listPhotos(mineOnly ? req.session.user.id : null);

    res.render('photos/index', {
      title: mineOnly ? 'Ảnh của tôi — Photo Gallery' : 'Thư viện ảnh — Photo Gallery',
      photos,
      mineOnly: Boolean(mineOnly),
      success: req.query.success || null,
      error: req.query.error || null,
    });
  } catch (err) {
    next(err);
  }
}

async function renderPhotoDetail(req, res, next) {
  try {
    const photo = await photoService.getPhotoById(req.params.id);
    if (!photo) {
      return res.status(404).render('errors/404', { title: 'Không tìm thấy ảnh' });
    }

    res.render('photos/show', {
      title: `${photo.altText} — Chi tiết ảnh`,
      photo,
      success: req.query.success || null,
      error: req.query.error || null,
    });
  } catch (err) {
    next(err);
  }
}

function renderUploadForm(req, res) {
  res.render('photos/upload', {
    title: 'Tải ảnh lên — Photo Gallery',
  });
}

async function handleApiUpload(req, res, next) {
  try {
    const files = req.files || [];
    if (files.length < MIN_FILES_PER_REQUEST || files.length > MAX_FILES_PER_REQUEST) {
      return res.status(400).json({
        error: `Số lượng file phải từ ${MIN_FILES_PER_REQUEST} đến ${MAX_FILES_PER_REQUEST} (nhận được ${files.length})`,
      });
    }

    const altTexts = req.body.altTexts || [];
    const results = await photoService.processAndSaveUploadBatch(req.session.user.id, files, altTexts);
    const successCount = results.filter((r) => r.status === 'success').length;
    const statusCode = successCount > 0 ? 200 : 422;

    return res.status(statusCode).json({
      total: files.length,
      successCount,
      failedCount: files.length - successCount,
      results,
    });
  } catch (err) {
    next(err);
  }
}

async function handleDeletePhoto(req, res, next) {
  try {
    await photoService.deletePhotoByOwner(req.params.id, req.session.user.id);
    return res.redirect(303, '/photos?success=' + encodeURIComponent('Đã xóa ảnh và dọn sạch kho lưu trữ'));
  } catch (err) {
    if (err.status === 404 || err.status === 403) {
      return res.status(err.status).redirect(303, '/photos?error=' + encodeURIComponent(err.message));
    }
    next(err);
  }
}

/**
 * Phục vụ media từ Storage Driver (SeaweedFS hoặc Local) với đúng Content-Type và Cache-Control.
 */
async function handleServeMedia(req, res) {
  try {
    const storageKey = req.params[0];
    if (!storageKey || storageKey.includes('..')) {
      return res.status(400).send('Invalid media key');
    }

    const storage = getStorageDriver();
    const stream = await storage.getObjectStream(storageKey);

    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

    stream.on('error', () => {
      if (!res.headersSent) res.status(404).send('Media not found');
    });
    stream.pipe(res);
  } catch {
    if (!res.headersSent) {
      res.status(404).send('Media not found');
    }
  }
}

async function handleInitChunkUpload(req, res) {
  try {
    const { filename, totalSize, altText } = req.body || {};
    const session = chunkUploadService.initChunkUpload({
      userId: req.session.user.id,
      filename,
      totalSize,
      altText,
    });
    return res.status(201).json(session);
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }
}

async function handlePatchChunkUpload(req, res) {
  try {
    const offset = Number(req.headers['upload-offset']);
    if (!Number.isInteger(offset) || offset < 0) {
      return res.status(400).json({ error: 'Thiếu hoặc sai header Upload-Offset' });
    }

    const chunkBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const out = await chunkUploadService.appendChunk({
      uploadId: req.params.uploadId,
      userId: req.session.user.id,
      offset,
      chunkBuffer,
    });

    if (out.completed && out.result?.status === 'error') {
      return res.status(422).json(out);
    }
    return res.status(200).json(out);
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }
}

module.exports = {
  renderGallery,
  renderPhotoDetail,
  renderUploadForm,
  handleApiUpload,
  handleInitChunkUpload,
  handlePatchChunkUpload,
  handleDeletePhoto,
  handleServeMedia,
};
