const express = require("express");
const mongoose = require("mongoose");
const User = require("../models/User");
const GameAccount = require("../models/GameAccount");
const {
  KcTopupRequest, KcWithdrawRequest, RobuxWithdrawRequest, Lootbox, SpinWheel,
} = require("../models/GameFeatures");
const { requireAuth, requireAdmin } = require("../middleware/auth");
const { gachaLimiter } = require("../middleware/rateLimiters");

const router = express.Router();
router.use(requireAuth);

// Tỉ lệ quy đổi KC: 50k = 1060 KC, nhân tuyến tính
const KC_PACKAGES = [50000, 100000, 200000, 500000, 1000000].map(price => ({
  price, kc: Math.round((price / 50000) * 1060),
}));
router.get("/kc-packages", (req, res) => res.json({ packages: KC_PACKAGES }));

/* ---------------- Nạp KC (admin tự nạp ngoài, không tự động) ---------------- */
router.post("/kc-topup", async (req, res) => {
  const { ffId, packagePrice } = req.body;
  const pkg = KC_PACKAGES.find(p => p.price === Number(packagePrice));
  if (!ffId || !pkg) return res.status(400).json({ error: "Thiếu ID hoặc gói nạp không hợp lệ." });

  const session = await mongoose.startSession();
  try {
    let result = null;
    await session.withTransaction(async () => {
      const user = await User.findOneAndUpdate(
        { _id: req.user._id, balance: { $gte: pkg.price } },
        { $inc: { balance: -pkg.price } },
        { new: true, session }
      );
      if (!user) throw new Error("INSUFFICIENT_BALANCE");

      const request = await KcTopupRequest.create([{
        user: req.user._id, username: req.user.username, ffId,
        packagePrice: pkg.price, kcAmount: pkg.kc,
      }], { session });
      result = { request: request[0], newBalance: user.balance };
    });
    res.status(201).json(result);
  } catch (err) {
    if (err.message === "INSUFFICIENT_BALANCE") return res.status(402).json({ error: "Số dư không đủ." });
    console.error(err);
    res.status(500).json({ error: "Lỗi máy chủ." });
  } finally {
    session.endSession();
  }
});

router.get("/kc-topup", requireAdmin, async (req, res) => {
  res.json({ requests: await KcTopupRequest.find().sort({ createdAt: -1 }) });
});
router.post("/kc-topup/:id/approve", requireAdmin, async (req, res) => {
  const r = await KcTopupRequest.findById(req.params.id);
  if (!r || r.status !== "pending") return res.status(409).json({ error: "Yêu cầu đã xử lý." });
  r.status = "approved";
  await r.save();
  res.json({ success: true });
});
router.post("/kc-topup/:id/reject", requireAdmin, async (req, res) => {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const r = await KcTopupRequest.findById(req.params.id).session(session);
      if (!r || r.status !== "pending") throw new Error("ALREADY_HANDLED");
      await User.findOneAndUpdate({ _id: r.user }, { $inc: { balance: r.packagePrice } }, { session });
      r.status = "rejected";
      await r.save({ session });
    });
    res.json({ success: true });
  } catch (err) {
    res.status(409).json({ error: "Yêu cầu đã xử lý." });
  } finally {
    session.endSession();
  }
});

/* ---------------- Rút KC (admin duyệt theo số dư KC) ---------------- */
router.post("/kc-withdraw", async (req, res) => {
  const { ffId, kcAmount } = req.body;
  const amt = Number(kcAmount);
  if (!ffId || !amt || amt <= 0) return res.status(400).json({ error: "Thiếu ID hoặc số KC không hợp lệ." });
  if ((req.user.kcBalance || 0) < amt) return res.status(402).json({ error: "Số dư KC không đủ." });

  const request = await KcWithdrawRequest.create({ user: req.user._id, username: req.user.username, ffId, kcAmount: amt });
  res.status(201).json({ request });
});
router.get("/kc-withdraw", requireAdmin, async (req, res) => {
  res.json({ requests: await KcWithdrawRequest.find().sort({ createdAt: -1 }) });
});
router.post("/kc-withdraw/:id/approve", requireAdmin, async (req, res) => {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const r = await KcWithdrawRequest.findById(req.params.id).session(session);
      if (!r || r.status !== "pending") throw new Error("ALREADY_HANDLED");
      const user = await User.findOneAndUpdate(
        { _id: r.user, kcBalance: { $gte: r.kcAmount } },
        { $inc: { kcBalance: -r.kcAmount } },
        { new: true, session }
      );
      if (!user) throw new Error("INSUFFICIENT_KC");
      r.status = "approved";
      await r.save({ session });
    });
    res.json({ success: true });
  } catch (err) {
    if (err.message === "INSUFFICIENT_KC") return res.status(402).json({ error: "User không còn đủ KC." });
    res.status(409).json({ error: "Yêu cầu đã xử lý." });
  } finally {
    session.endSession();
  }
});
router.post("/kc-withdraw/:id/reject", requireAdmin, async (req, res) => {
  const r = await KcWithdrawRequest.findById(req.params.id);
  if (!r || r.status !== "pending") return res.status(409).json({ error: "Yêu cầu đã xử lý." });
  r.status = "rejected";
  await r.save();
  res.json({ success: true });
});

/* ---------------- Rút Robux (user tạo gamepass, admin mua tay) ---------------- */
router.post("/robux-withdraw", async (req, res) => {
  const { robloxUsername, gamepassLink, robuxAmount } = req.body;
  if (!robloxUsername || !gamepassLink || !gamepassLink.includes("roblox.com") || !robuxAmount) {
    return res.status(400).json({ error: "Thiếu thông tin hoặc link Gamepass không hợp lệ." });
  }
  const request = await RobuxWithdrawRequest.create({
    user: req.user._id, username: req.user.username, robloxUsername, gamepassLink, robuxAmount: Number(robuxAmount),
  });
  res.status(201).json({ request });
});
router.get("/robux-withdraw", requireAdmin, async (req, res) => {
  res.json({ requests: await RobuxWithdrawRequest.find().sort({ createdAt: -1 }) });
});
router.post("/robux-withdraw/:id/approve", requireAdmin, async (req, res) => {
  const r = await RobuxWithdrawRequest.findById(req.params.id);
  if (!r || r.status !== "pending") return res.status(409).json({ error: "Yêu cầu đã xử lý." });
  r.status = "approved";
  await r.save();
  res.json({ success: true });
});
router.post("/robux-withdraw/:id/reject", requireAdmin, async (req, res) => {
  const r = await RobuxWithdrawRequest.findById(req.params.id);
  if (!r || r.status !== "pending") return res.status(409).json({ error: "Yêu cầu đã xử lý." });
  r.status = "rejected";
  await r.save();
  res.json({ success: true });
});

/* ---------------- Túi mù (tỉ lệ ẩn khỏi user, chỉ trả về tên + giá) ---------------- */
router.get("/lootboxes", async (req, res) => {
  // CHỦ Ý không trả field "pool" (chứa tỉ lệ %) cho user thường — chỉ admin mới thấy qua route riêng.
  const boxes = await Lootbox.find({ active: true }, "name price createdAt");
  res.json({ lootboxes: boxes });
});
router.get("/lootboxes/admin", requireAdmin, async (req, res) => {
  const boxes = await Lootbox.find().populate("pool.accId", "name");
  res.json({ lootboxes: boxes });
});
router.post("/lootboxes", requireAdmin, async (req, res) => {
  const { name, price, pool } = req.body; // pool: [{accId, chance}]
  const total = (pool || []).reduce((s, p) => s + Number(p.chance), 0);
  if (!name || !price || !pool || pool.length === 0) return res.status(400).json({ error: "Thiếu thông tin túi mù." });
  if (Math.abs(total - 100) > 0.5) return res.status(400).json({ error: `Tổng tỉ lệ phải = 100%, hiện tại = ${total}%.` });
  const box = await Lootbox.create({ name, price, pool });
  res.status(201).json({ lootbox: box });
});
router.delete("/lootboxes/:id", requireAdmin, async (req, res) => {
  await Lootbox.findByIdAndDelete(req.params.id);
  res.json({ success: true });
});

router.post("/lootboxes/:id/open", gachaLimiter, async (req, res) => {
  const session = await mongoose.startSession();
  try {
    let resultPayload = null;
    await session.withTransaction(async () => {
      const box = await Lootbox.findById(req.params.id).session(session);
      if (!box || !box.active) throw new Error("NOT_FOUND");

      const user = await User.findOneAndUpdate(
        { _id: req.user._id, balance: { $gte: box.price } },
        { $inc: { balance: -box.price } },
        { new: true, session }
      );
      if (!user) throw new Error("INSUFFICIENT_BALANCE");

      // Random theo tỉ lệ — tính toán 100% ở SERVER, user không bao giờ thấy % hay
      // có cách nào can thiệp vào kết quả random này từ phía client.
      const roll = Math.random() * 100;
      let cumulative = 0;
      let won = box.pool[box.pool.length - 1];
      for (const item of box.pool) {
        cumulative += item.chance;
        if (roll <= cumulative) { won = item; break; }
      }

      const account = await GameAccount.findOneAndUpdate(
        { _id: won.accId, stock: { $gt: 0 } },
        { $inc: { stock: -1 } },
        { new: true, session }
      );

      if (account) {
        if (account.stock === 0) { account.status = "sold"; await account.save({ session }); }
        await User.findByIdAndUpdate(req.user._id, {
          $push: { orders: { accountId: account._id, name: account.name, price: 0, deliveryType: account.deliveryType, creds: account.creds, credsFileUrl: account.credsFileUrl } },
        }, { session });
        resultPayload = { won: true, accountName: account.name };
      } else {
        resultPayload = { won: false, message: "Acc thưởng đã hết hàng, liên hệ admin để được bù." };
      }
    });
    res.json(resultPayload);
  } catch (err) {
    if (err.message === "NOT_FOUND") return res.status(404).json({ error: "Túi mù không tồn tại." });
    if (err.message === "INSUFFICIENT_BALANCE") return res.status(402).json({ error: "Số dư không đủ." });
    console.error(err);
    res.status(500).json({ error: "Lỗi máy chủ." });
  } finally {
    session.endSession();
  }
});

/* ---------------- Vòng quay (tỉ lệ ẩn khỏi user) ---------------- */
router.get("/spin-wheels", async (req, res) => {
  const wheels = await SpinWheel.find({ active: true }, "name price slots.label slots.type slots.amount");
  // Vẫn cần gửi label/type/amount để vẽ bánh xe, nhưng KHÔNG gửi "chance" (tỉ lệ %) ra ngoài.
  const sanitized = wheels.map(w => ({
    _id: w._id, name: w.name, price: w.price,
    slots: w.slots.map(s => ({ label: s.label, type: s.type, amount: s.amount })),
  }));
  res.json({ spinWheels: sanitized });
});
router.get("/spin-wheels/admin", requireAdmin, async (req, res) => {
  res.json({ spinWheels: await SpinWheel.find() });
});
router.post("/spin-wheels", requireAdmin, async (req, res) => {
  const { name, price, slots } = req.body;
  const total = (slots || []).reduce((s, x) => s + Number(x.chance), 0);
  if (!name || !price || !slots || slots.length === 0) return res.status(400).json({ error: "Thiếu thông tin vòng quay." });
  if (Math.abs(total - 100) > 0.5) return res.status(400).json({ error: `Tổng tỉ lệ phải = 100%, hiện tại = ${total}%.` });
  const wheel = await SpinWheel.create({ name, price, slots });
  res.status(201).json({ spinWheel: wheel });
});
router.delete("/spin-wheels/:id", requireAdmin, async (req, res) => {
  await SpinWheel.findByIdAndDelete(req.params.id);
  res.json({ success: true });
});

router.post("/spin-wheels/:id/spin", gachaLimiter, async (req, res) => {
  const { qty } = req.body;
  const spinQty = Math.min(Math.max(Number(qty) || 1, 1), 10);

  const session = await mongoose.startSession();
  try {
    let resultPayload = null;
    await session.withTransaction(async () => {
      const wheel = await SpinWheel.findById(req.params.id).session(session);
      if (!wheel || !wheel.active) throw new Error("NOT_FOUND");

      const totalCost = wheel.price * spinQty;
      const user = await User.findOneAndUpdate(
        { _id: req.user._id, balance: { $gte: totalCost } },
        { $inc: { balance: -totalCost } },
        { new: true, session }
      );
      if (!user) throw new Error("INSUFFICIENT_BALANCE");

      const results = [];
      for (let i = 0; i < spinQty; i++) {
        const roll = Math.random() * 100;
        let cumulative = 0;
        let won = wheel.slots[wheel.slots.length - 1];
        for (const slot of wheel.slots) {
          cumulative += slot.chance;
          if (roll <= cumulative) { won = slot; break; }
        }
        results.push({ type: won.type, amount: won.amount, label: won.label });
      }

      const kcTotal = results.filter(r => r.type === "kc").reduce((s, r) => s + r.amount, 0);
      if (kcTotal > 0) {
        await User.findByIdAndUpdate(req.user._id, { $inc: { kcBalance: kcTotal } }, { session });
      }

      resultPayload = { results, firstResultIndex: wheel.slots.findIndex(s => s.label === results[0].label) };
    });
    res.json(resultPayload);
  } catch (err) {
    if (err.message === "NOT_FOUND") return res.status(404).json({ error: "Vòng quay không tồn tại." });
    if (err.message === "INSUFFICIENT_BALANCE") return res.status(402).json({ error: "Số dư không đủ." });
    console.error(err);
    res.status(500).json({ error: "Lỗi máy chủ." });
  } finally {
    session.endSession();
  }
});

module.exports = router;
