const mongoose = require("mongoose");

/* Nạp KC qua ID — admin tự nạp ngoài Garena, không tự động */
const kcTopupRequestSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  username: { type: String, required: true },
  ffId: { type: String, required: true },
  packagePrice: { type: Number, required: true },
  kcAmount: { type: Number, required: true },
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
}, { timestamps: true });

/* Rút KC — user có kcBalance riêng, admin duyệt nếu đủ */
const kcWithdrawRequestSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  username: { type: String, required: true },
  ffId: { type: String, required: true },
  kcAmount: { type: Number, required: true, min: 1 },
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
}, { timestamps: true });

/* Rút Robux qua Gamepass — user tự tạo gamepass, admin vào mua thủ công */
const robuxWithdrawRequestSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  username: { type: String, required: true },
  robloxUsername: { type: String, required: true },
  gamepassLink: { type: String, required: true },
  robuxAmount: { type: Number, required: true, min: 1 },
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
}, { timestamps: true });

/* Túi mù acc — tỉ lệ ẩn khỏi user, chỉ admin set và xem */
const lootboxSchema = new mongoose.Schema({
  name: { type: String, required: true },
  price: { type: Number, required: true, min: 0 },
  pool: [{
    accId: { type: mongoose.Schema.Types.ObjectId, ref: "GameAccount" },
    chance: { type: Number, required: true, min: 0, max: 100 }, // % — validate tổng = 100 ở route
  }],
  active: { type: Boolean, default: true },
}, { timestamps: true });

/* Vòng quay KC/Robux — tỉ lệ ẩn khỏi user */
const spinWheelSchema = new mongoose.Schema({
  name: { type: String, required: true },
  price: { type: Number, required: true, min: 0 },
  slots: [{
    type: { type: String, enum: ["kc", "robux"], required: true },
    amount: { type: Number, required: true, min: 0 },
    chance: { type: Number, required: true, min: 0, max: 100 },
    label: String,
  }],
  active: { type: Boolean, default: true },
}, { timestamps: true });

module.exports = {
  KcTopupRequest: mongoose.model("KcTopupRequest", kcTopupRequestSchema),
  KcWithdrawRequest: mongoose.model("KcWithdrawRequest", kcWithdrawRequestSchema),
  RobuxWithdrawRequest: mongoose.model("RobuxWithdrawRequest", robuxWithdrawRequestSchema),
  Lootbox: mongoose.model("Lootbox", lootboxSchema),
  SpinWheel: mongoose.model("SpinWheel", spinWheelSchema),
};
