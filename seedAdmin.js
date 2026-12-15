require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/User");

async function seed() {
  await mongoose.connect(process.env.MONGO_URI);

  const username = (process.env.ADMIN_USERNAME || "admin").toLowerCase();
  const password = process.env.ADMIN_PASSWORD;

  if (!password || password.length < 8) {
    console.error("Đặt ADMIN_PASSWORD trong .env với tối thiểu 8 ký tự trước khi chạy seed.");
    process.exit(1);
  }

  const existing = await User.findOne({ username });
  if (existing) {
    console.log(`Tài khoản admin "${username}" đã tồn tại, không tạo lại.`);
    process.exit(0);
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await User.create({ username, passwordHash, role: "admin" });
  console.log(`Đã tạo tài khoản admin "${username}". Đổi mật khẩu ngay sau khi đăng nhập lần đầu.`);
  process.exit(0);
}

seed().catch(err => {
  console.error(err);
  process.exit(1);
});
