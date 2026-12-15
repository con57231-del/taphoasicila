const rateLimit = require("express-rate-limit");

/*
  Rate limit theo IP cho từng loại endpoint. Đây là lớp chống DDoS/brute-force
  CƠ BẢN ở tầng ứng dụng — không thay thế được Cloudflare hay một WAF thật sự,
  nhưng chặn được phần lớn bot/script tấn công đơn giản. Để chống DDoS tầng
  mạng (flood hàng chục nghìn request/giây), bắt buộc phải đặt domain sau
  Cloudflare (miễn phí) và bật "Under Attack Mode" khi cần — xem README.md.
*/

// Đăng nhập: chặn brute-force dò mật khẩu
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 phút
  max: 10,                   // tối đa 10 lần thử / IP / 15 phút
  message: { error: "Thử đăng nhập quá nhiều lần, vui lòng thử lại sau 15 phút." },
  standardHeaders: true,
  legacyHeaders: false,
});

// Đăng ký: chặn script tạo hàng loạt tài khoản ảo
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 giờ
  max: 5,                    // tối đa 5 tài khoản mới / IP / giờ
  message: { error: "Tạo tài khoản quá nhiều lần từ địa chỉ này, vui lòng thử lại sau." },
  standardHeaders: true,
  legacyHeaders: false,
});

// Gửi yêu cầu nạp tiền: chặn spam yêu cầu rác
const depositLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 8,
  message: { error: "Gửi yêu cầu nạp tiền quá nhiều lần, vui lòng thử lại sau." },
  standardHeaders: true,
  legacyHeaders: false,
});

// Redeem key: chặn script dò key bằng brute-force
const redeemLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 15,
  message: { error: "Nhập key quá nhiều lần, vui lòng thử lại sau." },
  standardHeaders: true,
  legacyHeaders: false,
});

// Giới hạn chung toàn API — lớp bảo vệ cuối cùng
const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120, // tối đa 120 request / phút / IP cho toàn bộ API
  standardHeaders: true,
  legacyHeaders: false,
});

// Mở túi mù / quay vòng quay: chặn script spam quay liên tục để dò tỉ lệ hoặc gây tải
const gachaLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  message: { error: "Thao tác quá nhanh, vui lòng chậm lại." },
  standardHeaders: true,
  legacyHeaders: false,
});

module.exports = { loginLimiter, registerLimiter, depositLimiter, redeemLimiter, globalLimiter, gachaLimiter };
