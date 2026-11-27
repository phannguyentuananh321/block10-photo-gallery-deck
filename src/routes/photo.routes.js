const express = require('express');
const photoController = require('../controllers/photo.controller');
const { requireAuthPage, requireAuthApi } = require('../middleware/auth.middleware');
const { enforceRequestByteLimit, upload } = require('../middleware/upload.middleware');

const router = express.Router();

// SSR Pages
router.get('/photos', photoController.renderGallery);
router.get('/photos/:id', photoController.renderPhotoDetail);
router.get('/upload', requireAuthPage, photoController.renderUploadForm);

// Xóa ảnh theo chuẩn PRG (POST + _method=DELETE -> 303 See Other)
router.delete('/photos/:id', requireAuthPage, photoController.handleDeletePhoto);

// API Upload multipart/form-data (1-5 ảnh, trả JSON từng index)
router.post(
  '/api/photos/upload',
  requireAuthApi,
  enforceRequestByteLimit,
  upload.array('photos', 5),
  photoController.handleApiUpload
);

// API Upload từng phần (Chunked Upload qua PATCH)
router.post('/api/photos/chunk/init', requireAuthApi, photoController.handleInitChunkUpload);
router.patch(
  '/api/photos/chunk/:uploadId',
  requireAuthApi,
  express.raw({ type: 'application/octet-stream', limit: '2mb' }),
  photoController.handlePatchChunkUpload
);

// Media Delivery Endpoint (SeaweedFS / Local Storage)
router.get('/media/*', photoController.handleServeMedia);

module.exports = router;
