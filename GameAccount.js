const mongoose = require("mongoose");

const gameAccountSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  game: { type: String, required: true },
  price: { type: Number, required: true, min: 0 },
  imageUrl: String, // ảnh đại diện (thumbnail)
  imageUrls: [String], // nhiều ảnh demo chi tiết, hiện khi user bấm xem acc
  description: String,
  deliveryType: { type: String, enum: ["text", "file"], default: "text" },
  creds: String,          // dùng nếu deliveryType = "text" — KHÔNG trả về trong API danh sách công khai
  credsFileUrl: String,   // dùng nếu deliveryType = "file"

  stock: { type: Number, default: 1, min: 0 }, // số lượng còn lại
  releaseAt: Date, // null = mở bán ngay; có giá trị = ẩn/khóa mua cho tới thời điểm này

  status: { type: String, enum: ["available", "sold"], default: "available" },
}, { timestamps: true });

gameAccountSchema.methods.isReleased = function () {
  return !this.releaseAt || Date.now() >= this.releaseAt.getTime();
};
gameAccountSchema.methods.isInStock = function () {
  return this.stock > 0;
};

module.exports = mongoose.model("GameAccount", gameAccountSchema);
