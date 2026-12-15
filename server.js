require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const helmet = require("helmet");
const mongoSanitize = require("express-mongo-sanitize");

const { globalLimiter } = require("./middleware/rateLimiters");
const authRoutes = require("./routes/auth");
const accountRoutes = require("./routes/accounts");
const depositRoutes = require("./routes/deposits");
const adminRoutes = require("./routes/admin");
const gameFeatureRoutes = require("./routes/gameFeatures");

const app = express();

/*
  app.set("trust proxy", 1) là bắt buộc khi server đứng sau Cloudflare / Nginx /
  bất kỳ reverse proxy nào (gần như luôn luôn đúng khi deploy thật). Thiếu dòng
  này, req.ip sẽ trả về IP của proxy chứ không phải IP thật của người dùng —
  làm hỏng toàn bộ rate limiter và tính năng khóa key theo IP.
*/
app.set("trust proxy", 1);

// Helmet: tự động thêm các HTTP header bảo mật (chống clickjacking, sniffing, v.v.)
app.use(helmet());

// CORS: chỉ cho phép các origin được khai báo trong .env gọi API này
const allowedOrigins = (process.env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
app.use(cors({
  origin: function (origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    callback(new Error("Origin không được phép (CORS)."));
  },
  credentials: true,
}));

app.use(express.json({ limit: "2mb" }));

// Chặn NoSQL injection qua query/body (vd: {"$gt": ""} để bypass check mật khẩu)
app.use(mongoSanitize());

// Giới hạn request chung cho toàn bộ API — lớp chống DDoS cơ bản ở tầng ứng dụng
app.use(globalLimiter);

app.use("/api/auth", authRoutes);
app.use("/api/accounts", accountRoutes);
app.use("/api/deposits", depositRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/game", gameFeatureRoutes);

app.get("/api/health", (req, res) => res.json({ status: "ok" }));

// Xử lý lỗi tập trung — không bao giờ để lộ stack trace thật cho client
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: "Đã xảy ra lỗi, vui lòng thử lại." });
});

const PORT = process.env.PORT || 4000;

mongoose.connect(process.env.MONGO_URI)
  .then(() => {
    console.log("Đã kết nối MongoDB");
    app.listen(PORT, () => console.log(`Server chạy tại cổng ${PORT}`));
  })
  .catch(err => {
    console.error("Không kết nối được MongoDB:", err.message);
    process.exit(1);
  });
