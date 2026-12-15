const express = require("express");
const mongoose = require("mongoose");
const DepositRequest = require("../models/DepositRequest");
const User = require("../models/User");
const { requireAuth, requireAdmin } = require("../middleware/auth");
const { depositLimiter } = require("../middleware/rateLimiters");

const router = express.Router();

// User gửi yêu cầu nạp tiền sau khi chuyển khoản thủ công.
// Nội dung chuyển khoản luôn là username viết hoa của chính user đó —
// đây là lý do an toàn nhất để không phải tin bất kỳ dữ liệu "nội dung CK"
// nào mà client tự gửi lên: server tự tính lại từ req.user.username.
router.post("/", requireAuth, depositLimiter, async (req, res) => {
  const { amount, note } = req.body;
  const amt = Number(amount);
  if (!amt || amt < 1000) {
    return res.status(400).json({ error: "Số tiền không hợp lệ." });
  }
  const request = await DepositRequest.create({
    user: req.user._id,
    username: req.user.username,
    amount: amt,
    note: note || "",
  });
  res.status(201).json({ request });
});

// Admin xem tất cả yêu cầu
router.get("/", requireAuth, requireAdmin, async (req, res) => {
  const requests = await DepositRequest.find().sort({ createdAt: -1 });
  res.json({ requests });
});

// Admin duyệt — cộng tiền trong transaction
router.post("/:id/approve", requireAuth, requireAdmin, async (req, res) => {
  const session = await mongoose.startSession();
  try {
    let newBalance = null;
    await session.withTransaction(async () => {
      const request = await DepositRequest.findById(req.params.id).session(session);
      if (!request || request.status !== "pending") throw new Error("ALREADY_HANDLED");

      const user = await User.findByIdAndUpdate(
        request.user,
        { $inc: { balance: request.amount } },
        { new: true, session }
      );
      if (!user) throw new Error("USER_NOT_FOUND");

      request.status = "approved";
      request.reviewedBy = req.user._id;
      request.reviewedAt = new Date();
      await request.save({ session });

      newBalance = user.balance;
    });
    res.json({ success: true, newBalance });
  } catch (err) {
    if (err.message === "ALREADY_HANDLED") return res.status(409).json({ error: "Yêu cầu đã được xử lý trước đó." });
    console.error(err);
    res.status(500).json({ error: "Lỗi máy chủ." });
  } finally {
    session.endSession();
  }
});

router.post("/:id/reject", requireAuth, requireAdmin, async (req, res) => {
  const request = await DepositRequest.findById(req.params.id);
  if (!request || request.status !== "pending") return res.status(409).json({ error: "Yêu cầu đã được xử lý." });
  request.status = "rejected";
  request.reviewedBy = req.user._id;
  request.reviewedAt = new Date();
  await request.save();
  res.json({ success: true });
});

module.exports = router;
