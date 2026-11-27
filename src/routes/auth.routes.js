const express = require('express');
const authController = require('../controllers/auth.controller');

const router = express.Router();

router.get('/login', authController.renderLogin);
router.post('/login', authController.handleLogin);
router.get('/register', authController.renderRegister);
router.post('/register', authController.handleRegister);
router.post('/logout', authController.handleLogout);

module.exports = router;
