const express = require("express");
const mongoose = require("mongoose");
const GameAccount = require("../models/GameAccount");
const User = require("../models/User");
const { requireAuth, requireAdmin } = require("../middleware/auth");

const router = express.Router();

// Danh sách công khai — KHÔNG trả trường creds/credsFileUrl ra ngoài
router.get("/", async (req, res) => {
  const accounts = await GameAccount.find({}, "-creds -credsFileUrl").sort({ createdAt: -1 });
  res.json({ accounts });
});

// Mua acc — bắt buộc dùng transaction để tránh race condition
// (vd: user mở 2 tab, bấm mua acc giá 300k cùng lúc với số dư chỉ đủ mua 1 lần,
// hoặc 2 user cùng bấm mua acc cuối cùng còn 1 cái trong kho)
router.post("/:id/buy", requireAuth, async (req, res) => {
  const session = await mongoose.startSession();
  try {
    let resultPayload = null;

    await session.withTransaction(async () => {
      const account = await GameAccount.findById(req.params.id).session(session);
      if (!account) throw new Error("UNAVAILABLE");
      if (!account.isReleased()) throw new Error("NOT_RELEASED");
      if (!account.isInStock()) throw new Error("OUT_OF_STOCK");

      // findOneAndUpdate với điều kiện balance >= price trong CÙNG MỘT thao tác DB
      // là chìa khóa chống hack số dư: không có khoảng hở giữa "check" và "trừ tiền".
      const updatedUser = await User.findOneAndUpdate(
        { _id: req.user._id, balance: { $gte: account.price } },
        {
          $inc: { balance: -account.price },
          $push: {
            orders: {
              accountId: account._id,
              name: account.name,
              price: account.price,
              deliveryType: account.deliveryType,
              creds: account.deliveryType === "text" ? account.creds : undefined,
              credsFileUrl: account.deliveryType === "file" ? account.credsFileUrl : undefined,
            },
          },
        },
        { new: true, session }
      );

      if (!updatedUser) throw new Error("INSUFFICIENT_BALANCE");

      // $inc: -1 trong điều kiện stock > 0 — cùng một thao tác DB, không có khoảng hở
      // để 2 request đồng thời cùng mua acc cuối cùng trong kho.
      const stockUpdated = await GameAccount.findOneAndUpdate(
        { _id: account._id, stock: { $gt: 0 } },
        { $inc: { stock: -1 } },
        { new: true, session }
      );
      if (!stockUpdated) throw new Error("OUT_OF_STOCK");
      if (stockUpdated.stock === 0) {
        stockUpdated.status = "sold";
        await stockUpdated.save({ session });
      }

      resultPayload = {
        balance: updatedUser.balance,
        order: updatedUser.orders[updatedUser.orders.length - 1],
        remainingStock: stockUpdated.stock,
      };
    });

    res.json(resultPayload);
  } catch (err) {
    if (err.message === "UNAVAILABLE") return res.status(409).json({ error: "Acc không tồn tại." });
    if (err.message === "NOT_RELEASED") return res.status(403).json({ error: "Acc chưa tới giờ mở bán." });
    if (err.message === "OUT_OF_STOCK") return res.status(409).json({ error: "Acc đã hết hàng." });
    if (err.message === "INSUFFICIENT_BALANCE") return res.status(402).json({ error: "Số dư không đủ." });
    console.error(err);
    res.status(500).json({ error: "Lỗi máy chủ, vui lòng thử lại." });
  } finally {
    session.endSession();
  }
});

// ---- Admin only ----
router.post("/", requireAuth, requireAdmin, async (req, res) => {
  const { name, game, price, imageUrl, description, deliveryType, creds, credsFileUrl, stock, releaseAt } = req.body;
  if (!name || !game || !price || price <= 0) {
    return res.status(400).json({ error: "Thiếu tên, game hoặc giá không hợp lệ." });
  }
  const account = await GameAccount.create({
    name, game, price, imageUrl, description,
    deliveryType: deliveryType || "text", creds, credsFileUrl,
    stock: stock != null ? Number(stock) : 1,
    releaseAt: releaseAt ? new Date(releaseAt) : undefined,
  });
  res.status(201).json({ account });
});

router.patch("/:id", requireAuth, requireAdmin, async (req, res) => {
  const { stock, releaseAt, price } = req.body;
  const update = {};
  if (stock != null) update.stock = Number(stock);
  if (price != null) update.price = Number(price);
  if (releaseAt !== undefined) update.releaseAt = releaseAt ? new Date(releaseAt) : null;
  const account = await GameAccount.findByIdAndUpdate(req.params.id, update, { new: true });
  if (!account) return res.status(404).json({ error: "Không tìm thấy acc." });
  res.json({ account });
});

router.delete("/:id", requireAuth, requireAdmin, async (req, res) => {
  await GameAccount.findByIdAndDelete(req.params.id);
  res.json({ success: true });
});

module.exports = router;
