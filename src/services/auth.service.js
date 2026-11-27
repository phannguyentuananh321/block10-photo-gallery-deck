const bcrypt = require('bcryptjs');
const prisma = require('../lib/prisma');

async function registerUser(username, password) {
  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) {
    const err = new Error('Tên đăng nhập đã tồn tại');
    err.status = 409;
    throw err;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: { username, passwordHash },
    select: { id: true, username: true, createdAt: true },
  });
  return user;
}

async function authenticateUser(username, password) {
  const user = await prisma.user.findUnique({ where: { username } });
  if (!user) {
    const err = new Error('Sai tên đăng nhập hoặc mật khẩu');
    err.status = 401;
    throw err;
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    const err = new Error('Sai tên đăng nhập hoặc mật khẩu');
    err.status = 401;
    throw err;
  }

  return { id: user.id, username: user.username };
}

module.exports = {
  registerUser,
  authenticateUser,
};
