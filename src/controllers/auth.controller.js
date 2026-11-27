const { authSchema } = require('../validators/auth.validator');
const authService = require('../services/auth.service');

function renderLogin(req, res) {
  if (req.session?.user) return res.redirect(303, '/photos');
  res.render('auth/login', {
    title: 'Đăng nhập — Photo Gallery',
    error: req.query.error || null,
    success: req.query.success || null,
  });
}

function renderRegister(req, res) {
  if (req.session?.user) return res.redirect(303, '/photos');
  res.render('auth/register', {
    title: 'Đăng ký — Photo Gallery',
    error: req.query.error || null,
  });
}

async function handleLogin(req, res) {
  const parsed = authSchema.safeParse(req.body);
  if (!parsed.success) {
    const msg = parsed.error.errors[0]?.message || 'Dữ liệu không hợp lệ';
    return res.redirect(303, '/auth/login?error=' + encodeURIComponent(msg));
  }

  try {
    const user = await authService.authenticateUser(parsed.data.username, parsed.data.password);
    req.session.user = { id: user.id, username: user.username };
    return res.redirect(303, '/photos?success=' + encodeURIComponent('Đăng nhập thành công'));
  } catch (err) {
    return res.redirect(303, '/auth/login?error=' + encodeURIComponent(err.message));
  }
}

async function handleRegister(req, res) {
  const parsed = authSchema.safeParse(req.body);
  if (!parsed.success) {
    const msg = parsed.error.errors[0]?.message || 'Dữ liệu không hợp lệ';
    return res.redirect(303, '/auth/register?error=' + encodeURIComponent(msg));
  }

  try {
    const user = await authService.registerUser(parsed.data.username, parsed.data.password);
    req.session.user = { id: user.id, username: user.username };
    return res.redirect(303, '/photos?success=' + encodeURIComponent('Đăng ký thành công'));
  } catch (err) {
    return res.redirect(303, '/auth/register?error=' + encodeURIComponent(err.message));
  }
}

function handleLogout(req, res) {
  req.session.destroy(() => {
    res.redirect(303, '/photos?success=' + encodeURIComponent('Đã đăng xuất'));
  });
}

module.exports = {
  renderLogin,
  renderRegister,
  handleLogin,
  handleRegister,
  handleLogout,
};
