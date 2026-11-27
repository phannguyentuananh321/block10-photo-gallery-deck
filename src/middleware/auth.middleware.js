function attachUser(req, res, next) {
  res.locals.currentUser = req.session?.user || null;
  next();
}

function requireAuthPage(req, res, next) {
  if (!req.session?.user) {
    return res.redirect(303, '/auth/login?error=' + encodeURIComponent('Vui lòng đăng nhập để thực hiện thao tác này'));
  }
  next();
}

function requireAuthApi(req, res, next) {
  if (!req.session?.user) {
    return res.status(401).json({
      error: 'Unauthorized: Vui lòng đăng nhập trước khi tải ảnh lên',
    });
  }
  next();
}

module.exports = {
  attachUser,
  requireAuthPage,
  requireAuthApi,
};
