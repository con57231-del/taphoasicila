const express = require("express");
const crypto = require("crypto");
const User = require("../models/User");
const GameAccount = require("../models/GameAccount");
const { Notification, RedeemKey, Event, SiteConfig } = require("../models/Misc");
const { requireAuth, requireAdmin } = require("../middleware/auth");
const { redeemLimiter } = require("../middleware/rateLimiters");

const router = express.Router();
router.use(requireAuth);

/* ---------------- Balance adjustment (cộng/trừ tiền tay) ---------------- */
router.post("/users/:username/adjust-balance", requireAdmin, async (req, res) => {
  const { amount, mode, reason } = req.body; // mode: "add" | "sub"
  const amt = Number(amount);
  if (!amt || amt <= 0) return res.status(400).json({ error: "Số tiền không hợp lệ." });

  const delta = mode === "sub" ? -amt : amt;
  const user = await User.findOne({ username: String(req.params.username).toLowerCase() });
  if (!user) return res.status(404).json({ error: "Không tìm thấy user." });
  if (mode === "sub" && user.balance < amt) return res.status(400).json({ error: "Số dư user không đủ để trừ." });

  user.balance += delta;
  await user.save();
  res.json({ success: true, newBalance: user.balance, reason: reason || null });
});

/* ---------------- Ban / unban (với thời gian + lý do) ---------------- */
router.post("/users/:username/ban", requireAdmin, async (req, res) => {
  const { reason, days } = req.body; // days: 0 = vĩnh viễn
  const user = await User.findOne({ username: req.params.username.toLowerCase() });
  if (!user) return res.status(404).json({ error: "Không tìm thấy user." });

  user.banned = true;
  user.banReason = reason || "Không nêu lý do";
  user.bannedAt = new Date();
  user.bannedUntil = days && Number(days) > 0 ? new Date(Date.now() + Number(days) * 86400000) : undefined;
  await user.save();
  res.json({ success: true, bannedAt: user.bannedAt, bannedUntil: user.bannedUntil });
});

router.post("/users/:username/unban", requireAdmin, async (req, res) => {
  const user = await User.findOne({ username: req.params.username.toLowerCase() });
  if (!user) return res.status(404).json({ error: "Không tìm thấy user." });
  user.banned = false;
  user.banReason = undefined;
  user.bannedAt = undefined;
  user.bannedUntil = undefined;
  await user.save();
  res.json({ success: true });
});

router.get("/users", requireAdmin, async (req, res) => {
  const users = await User.find({ role: "user" }, "-passwordHash").sort({ createdAt: -1 });
  res.json({ users });
});

/* ---------------- Notifications (all / riêng user, kèm thời gian) ---------------- */
router.post("/notifications", requireAdmin, async (req, res) => {
  const { to, heading, body } = req.body;
  if (!heading || !body) return res.status(400).json({ error: "Thiếu tiêu đề hoặc nội dung." });
  const target = to || "all";
  const notif = await Notification.create({
    to: target,
    heading,
    body,
    displayStyle: target === "all" ? "bar" : "popup",
  });
  res.status(201).json({ notification: notif });
});

// User lấy thông báo dành cho mình (all + riêng username)
router.get("/notifications/mine", async (req, res) => {
  const notifs = await Notification.find({ $or: [{ to: "all" }, { to: req.user.username }] }).sort({ createdAt: -1 });
  res.json({ notifications: notifs });
});

/* ---------------- Events (vượt link) ---------------- */
router.get("/events", async (req, res) => {
  const events = await Event.find({ active: true }).sort({ createdAt: -1 });
  res.json({ events });
});
router.post("/events", requireAdmin, async (req, res) => {
  const { name, sub, link } = req.body;
  if (!name || !link) return res.status(400).json({ error: "Thiếu tên hoặc link." });
  const event = await Event.create({ name, sub, link });
  res.status(201).json({ event });
});
router.delete("/events/:id", requireAdmin, async (req, res) => {
  await Event.findByIdAndDelete(req.params.id);
  res.json({ success: true });
});

/* ---------------- Redeem keys (1 lần / 1 IP) ---------------- */
function genCode() {
  return "SICILA-" + crypto.randomBytes(4).toString("hex").toUpperCase();
}

router.post("/keys", requireAdmin, async (req, res) => {
  const { rewardType, rewardAmount, rewardAccId, qty } = req.body;
  const count = Math.min(Number(qty) || 1, 50);
  const keys = [];
  for (let i = 0; i < count; i++) {
    keys.push(await RedeemKey.create({
      code: genCode(),
      rewardType,
      rewardAmount: rewardType === "money" ? Number(rewardAmount) : undefined,
      rewardAccId: rewardType === "acc" ? rewardAccId : undefined,
    }));
  }
  res.status(201).json({ keys });
});

router.get("/keys", requireAdmin, async (req, res) => {
  const keys = await RedeemKey.find().sort({ createdAt: -1 });
  res.json({ keys });
});

// Redeem — khóa theo IP THẬT lấy từ request (không tin client gửi IP lên)
router.post("/keys/redeem", redeemLimiter, async (req, res) => {
  const { code } = req.body;
  const key = await RedeemKey.findOne({ code: String(code || "").toUpperCase() });
  if (!key) return res.status(404).json({ error: "Key không tồn tại." });
  if (key.usedBy) return res.status(409).json({ error: "Key này đã được sử dụng." });

  const realIp = req.ip; // Express đã cấu hình trust proxy, xem server.js

  key.usedBy = req.user._id;
  key.usedByIp = realIp;
  key.usedAt = new Date();
  await key.save();

  if (key.rewardType === "money") {
    const user = await User.findByIdAndUpdate(req.user._id, { $inc: { balance: key.rewardAmount } }, { new: true });
    return res.json({ rewardType: "money", amount: key.rewardAmount, newBalance: user.balance });
  } else {
    const account = await GameAccount.findById(key.rewardAccId);
    if (!account || account.status !== "available") {
      return res.status(409).json({ error: "Acc thưởng đã hết, liên hệ admin." });
    }
    account.status = "sold";
    await account.save();
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $push: { orders: { accountId: account._id, name: account.name, price: 0, deliveryType: account.deliveryType, creds: account.creds, credsFileUrl: account.credsFileUrl } } },
      { new: true }
    );
    return res.json({ rewardType: "acc", account: account.name });
  }
});

router.delete("/keys/:id", requireAdmin, async (req, res) => {
  await RedeemKey.findByIdAndDelete(req.params.id);
  res.json({ success: true });
});

/* ---------------- Site config (banner, thông báo hằng ngày, bật/tắt tính năng) ---------------- */
router.get("/site-config", async (req, res) => {
  const config = await SiteConfig.findOneAndUpdate({ key: "main" }, {}, { upsert: true, new: true });
  res.json({ config });
});
router.put("/site-config", requireAdmin, async (req, res) => {
  const { bannerImageUrl, dailyNotificationEnabled, dailyNotificationTitle, dailyNotificationBody, maintenanceMode } = req.body;
  const config = await SiteConfig.findOneAndUpdate(
    { key: "main" },
    { bannerImageUrl, dailyNotificationEnabled, dailyNotificationTitle, dailyNotificationBody, maintenanceMode },
    { upsert: true, new: true }
  );
  res.json({ config });
});

module.exports = router;
