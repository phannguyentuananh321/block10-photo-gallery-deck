const multer = require('multer');

function notFoundHandler(req, res) {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'Not Found' });
  }
  return res.status(404).render('errors/404', { title: '404 — Không tìm thấy trang' });
}

function errorHandler(err, req, res, _next) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({ error: 'Vượt quá tối đa 5 file hoặc sai tên trường upload (photos)' });
    }
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'Payload Too Large: Vượt ngưỡng kích thước cho phép' });
    }
    return res.status(400).json({ error: err.message });
  }

  console.error('[SERVER ERROR]', err);
  if (req.path.startsWith('/api/')) {
    return res.status(err.status || 500).json({ error: 'Lỗi hệ thống nội bộ' });
  }
  return res.status(err.status || 500).render('errors/500', { title: '500 — Lỗi hệ thống' });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
