const mongoose = require("mongoose");

const depositRequestSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  username: { type: String, required: true }, // snapshot để admin đối chiếu nội dung CK
  amount: { type: Number, required: true, min: 1000 },
  note: String,
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  reviewedAt: Date,
}, { timestamps: true });

module.exports = mongoose.model("DepositRequest", depositRequestSchema);
