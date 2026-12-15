const mongoose = require("mongoose");

/*
  Số dư (balance) KHÔNG BAO GIỜ được set trực tiếp từ dữ liệu client gửi lên.
  Mọi thay đổi số dư phải đi qua các hàm trong controllers (depositController,
  orderController) dùng $inc trong một transaction MongoDB, để tránh race
  condition khi nhiều request chạy cùng lúc (vd: 2 tab cùng bấm mua 1 lúc).
*/

const orderSchema = new mongoose.Schema({
  accountId: { type: mongoose.Schema.Types.ObjectId, ref: "GameAccount" },
  name: String,
  price: Number,
  deliveryType: { type: String, enum: ["text", "file"] },
  creds: String,       // chỉ điền sau khi mua thành công
  credsFileUrl: String,
  purchasedAt: { type: Date, default: Date.now },
}, { _id: false });

const userSchema = new mongoose.Schema({
  username: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    minlength: 5,
    maxlength: 20,
    match: /^[a-z][a-z0-9]*$/,
  },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ["user", "admin"], default: "user" },
  balance: { type: Number, default: 0, min: 0 },
  kcBalance: { type: Number, default: 0, min: 0 }, // KC quay trúng được, admin duyệt rút qua /kc-withdraw
  orders: [orderSchema],

  banned: { type: Boolean, default: false },
  banReason: String,
  bannedAt: Date,
  bannedUntil: Date, // null = vĩnh viễn

  // Chống spam đăng ký hàng loạt bằng script
  registeredIp: String,

  // Chống brute-force đăng nhập
  failedLoginAttempts: { type: Number, default: 0 },
  lockedUntil: Date,
}, { timestamps: true });

userSchema.methods.isCurrentlyBanned = function () {
  if (!this.banned) return false;
  if (this.bannedUntil && Date.now() > this.bannedUntil.getTime()) {
    // Hết hạn khóa, tự mở lại
    this.banned = false;
    this.banReason = undefined;
    this.bannedAt = undefined;
    this.bannedUntil = undefined;
    return false;
  }
  return true;
};

module.exports = mongoose.model("User", userSchema);
