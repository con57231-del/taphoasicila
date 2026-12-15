const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema({
  to: { type: String, default: "all" }, // "all" hoặc username cụ thể
  heading: { type: String, required: true },
  body: { type: String, required: true },
  // "all" hiện thành thanh ngang nhỏ góc trên; "direct" (riêng user) hiện popup lớn.
  // Lưu sẵn displayStyle để frontend không phải tự suy luận từ "to".
  displayStyle: { type: String, enum: ["bar", "popup"], default: "bar" },
}, { timestamps: true });

const redeemKeySchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true },
  rewardType: { type: String, enum: ["money", "acc"], required: true },
  rewardAmount: Number,
  rewardAccId: { type: mongoose.Schema.Types.ObjectId, ref: "GameAccount" },
  usedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  usedByIp: String,
  usedAt: Date,
}, { timestamps: true });

const eventSchema = new mongoose.Schema({
  name: { type: String, required: true },
  sub: String,
  link: { type: String, required: true },
  active: { type: Boolean, default: true },
}, { timestamps: true });

// Cấu hình chung của shop — cho phép admin bật/tắt tính năng mà không cần đụng code.
// Đây là cách thực tế để "thêm tùy chỉnh không cần code": các switch có sẵn,
// không phải tự sinh ra tính năng hoàn toàn mới (cái đó luôn cần code thật).
const siteConfigSchema = new mongoose.Schema({
  key: { type: String, unique: true, default: "main" },
  bannerImageUrl: String,
  dailyNotificationEnabled: { type: Boolean, default: false },
  dailyNotificationTitle: String,
  dailyNotificationBody: String,
  maintenanceMode: { type: Boolean, default: false },
}, { timestamps: true });

module.exports = {
  Notification: mongoose.model("Notification", notificationSchema),
  RedeemKey: mongoose.model("RedeemKey", redeemKeySchema),
  Event: mongoose.model("Event", eventSchema),
  SiteConfig: mongoose.model("SiteConfig", siteConfigSchema),
};
