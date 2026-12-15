const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const validator = require("validator");
const User = require("../models/User");
const { loginLimiter, registerLimiter } = require("../middleware/rateLimiters");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

function signToken(user) {
  return jwt.sign({ sub: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: "7d" });
}

// Quy tắc mật khẩu mạnh hơn bản demo: tối thiểu 8 ký tự, có chữ và số.
function isStrongPassword(pw) {
  return (
    typeof pw === "string" &&
    pw.length >= 8 &&
    pw.length <= 72 && // bcrypt giới hạn 72 byte
    /[a-zA-Z]/.test(pw) &&
    /[0-9]/.test(pw)
  );
}

function isValidUsername(u) {
  return typeof u === "string" && /^[a-z][a-z0-9]{4,19}$/.test(u);
}

router.post("/register", registerLimiter, async (req, res) => {
  try {
    const { username, password, honeypot } = req.body;

    // Honeypot: field ẩn mà người thật không thấy để điền, chỉ bot auto-fill form mới điền vào.
    // Nếu có giá trị, coi như request từ bot, âm thầm trả về lỗi chung chung.
    if (honeypot) {
      return res.status(400).json({ error: "Đăng ký thất bại." });
    }

    const uname = String(username || "").trim().toLowerCase();

    if (!isValidUsername(uname)) {
      return res.status(400).json({ error: "Tên đăng nhập 5-20 ký tự, bắt đầu bằng chữ, chỉ chữ thường và số." });
    }
    if (!isStrongPassword(password)) {
      return res.status(400).json({ error: "Mật khẩu tối thiểu 8 ký tự, phải có cả chữ và số." });
    }

    const existing = await User.findOne({ username: uname });
    if (existing) {
      return res.status(409).json({ error: "Tên đăng nhập đã tồn tại." });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const ip = req.ip;

    // Chặn 1 IP spam tạo quá nhiều tài khoản trong thời gian ngắn (ngoài rate limiter)
    const recentFromSameIp = await User.countDocuments({
      registeredIp: ip,
      createdAt: { $gt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    });
    if (recentFromSameIp >= 5) {
      return res.status(429).json({ error: "Địa chỉ này đã tạo quá nhiều tài khoản trong 24 giờ." });
    }

    const user = await User.create({ username: uname, passwordHash, registeredIp: ip });
    const token = signToken(user);
    res.status(201).json({
      token,
      user: { username: user.username, role: user.role, balance: user.balance },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Lỗi máy chủ, vui lòng thử lại." });
  }
});

router.post("/login", loginLimiter, async (req, res) => {
  try {
    const { username, password } = req.body;
    const uname = String(username || "").trim().toLowerCase();

    const user = await User.findOne({ username: uname });
    if (!user) {
      // Không tiết lộ "user không tồn tại" riêng để tránh dò username hợp lệ
      return res.status(401).json({ error: "Sai tên đăng nhập hoặc mật khẩu." });
    }

    // Khóa tài khoản tạm thời sau nhiều lần đăng nhập sai liên tiếp (chống brute-force)
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      const minsLeft = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
      return res.status(423).json({ error: `Tài khoản tạm khóa do đăng nhập sai nhiều lần. Thử lại sau ${minsLeft} phút.` });
    }

    const match = await bcrypt.compare(password, user.passwordHash);
    if (!match) {
      user.failedLoginAttempts += 1;
      if (user.failedLoginAttempts >= 5) {
        user.lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
        user.failedLoginAttempts = 0;
      }
      await user.save();
      return res.status(401).json({ error: "Sai tên đăng nhập hoặc mật khẩu." });
    }

    user.failedLoginAttempts = 0;
    user.lockedUntil = undefined;

    if (user.isCurrentlyBanned()) {
      await user.save();
      return res.status(403).json({
        error: "banned",
        banReason: user.banReason,
        bannedAt: user.bannedAt,
        bannedUntil: user.bannedUntil,
      });
    }

    await user.save();
    const token = signToken(user);
    res.json({ token, user: { username: user.username, role: user.role, balance: user.balance } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Lỗi máy chủ, vui lòng thử lại." });
  }
});

router.get("/me", requireAuth, (req, res) => {
  res.json({
    user: {
      username: req.user.username,
      role: req.user.role,
      balance: req.user.balance,
      orders: req.user.orders,
    },
  });
});

module.exports = router;
