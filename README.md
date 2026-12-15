# Sicila Store — Backend

Backend thật (Node.js + Express + MongoDB) cho shop bán acc game. Thay thế hoàn toàn
cho bản demo HTML chạy trong trình duyệt — số dư, đăng nhập, acc đều nằm trong
database, không ai sửa được bằng devtools console nữa.

## 1. Cài đặt local

```bash
git clone <your-repo-url>
cd sicila-store
npm install
cp .env.example .env
```

Mở `.env` và điền:
- `MONGO_URI`: tạo cluster miễn phí tại [MongoDB Atlas](https://www.mongodb.com/cloud/atlas/register), copy connection string vào.
- `JWT_SECRET`: chạy `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"` rồi dán kết quả vào.
- `ADMIN_USERNAME` / `ADMIN_PASSWORD`: tài khoản admin đầu tiên (mặc định `nghia200990` /
  `123123qbz` — **đổi mật khẩu này ngay sau khi deploy xong**, vì nó đã từng được
  gõ ra ở nơi khác nên không còn là bí mật an toàn để dùng lâu dài).
- `ALLOWED_ORIGINS`: domain frontend của bạn (vd: trang GitHub Pages).

Tạo tài khoản admin đầu tiên:
```bash
npm run seed
```

Chạy server:
```bash
npm run dev
```

Server chạy tại `http://localhost:4000`. Test nhanh: mở `http://localhost:4000/api/health`,
phải thấy `{"status":"ok"}`.

## 2. Đẩy code lên GitHub

```bash
git init
git add .
git commit -m "Initial backend"
git branch -M main
git remote add origin https://github.com/<ban>/sicila-store.git
git push -u origin main
```

**Quan trọng:** file `.env` đã nằm trong `.gitignore`, sẽ KHÔNG bị đẩy lên GitHub.
Không bao giờ commit `.env` — nếu lỡ commit, coi như `JWT_SECRET` và mật khẩu
MongoDB đã bị lộ, phải đổi lại toàn bộ ngay.

## 3. Deploy backend để chạy thật 24/7 (từng bước chi tiết với Render)

Render có free tier, không cần thẻ tín dụng, và là cách nhanh nhất để có server
chạy liên tục mà không cần tự quản lý máy.

1. Vào [render.com](https://render.com), đăng ký bằng tài khoản GitHub (để Render
   tự thấy repo của bạn).
2. Vào MongoDB Atlas trước (nếu chưa làm ở bước 1): [mongodb.com/cloud/atlas/register](https://www.mongodb.com/cloud/atlas/register) →
   tạo cluster free (M0) → Database Access tạo user/password → Network Access
   thêm `0.0.0.0/0` (cho phép mọi IP kết nối, cần thiết vì Render có IP động) →
   Connect → Drivers → copy connection string, đó là `MONGO_URI`.
3. Trên Render: Dashboard → **New** → **Web Service** → chọn repo `sicila-store`
   vừa đẩy lên GitHub ở bước 2.
4. Điền:
   - **Name**: `sicila-store` (hoặc tên bất kỳ, sẽ thành `https://ten-nay.onrender.com`)
   - **Region**: Singapore (gần Việt Nam nhất)
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Instance Type**: Free
5. Kéo xuống mục **Environment Variables**, thêm từng biến giống hệt file `.env`:
   `MONGO_URI`, `JWT_SECRET`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `PORT` (đặt `10000`,
   Render tự route), `ALLOWED_ORIGINS` (domain frontend của bạn).
6. Bấm **Create Web Service**. Render tự build và chạy — theo dõi log để thấy
   dòng "Server chạy tại cổng...". Khi xong, mở `https://ten-nay.onrender.com/api/health`
   phải thấy `{"status":"ok"}`.
7. Chạy seed admin một lần: Render Dashboard → chọn service → tab **Shell** →
   gõ `npm run seed`.

**Lưu ý về free tier:** Render free tier sẽ "ngủ" sau 15 phút không có request,
và mất khoảng 30-50 giây để "thức dậy" khi có request đầu tiên sau đó — không
thật sự 24/7 liên tục không gián đoạn. Để tránh việc này:
- Dùng một dịch vụ ping miễn phí như [UptimeRobot](https://uptimerobot.com) gọi
  `https://ten-nay.onrender.com/api/health` mỗi 5 phút để giữ server luôn thức.
- Hoặc nâng cấp lên gói trả phí thấp nhất của Render (~$7/tháng) để có server
  chạy liên tục thật sự không ngủ.

**Lựa chọn khác:**
- **Railway.app**: tương tự Render, free tier có giới hạn giờ chạy/tháng.
- **VPS riêng** (DigitalOcean, Vultr, Oracle Cloud free tier): cài Node.js + PM2,
  `git clone`, `npm install --production`, `pm2 start server.js --name sicila`,
  `pm2 startup` + `pm2 save` để tự khởi động lại khi server reboot — đây là cách
  chạy 24/7 thật sự ổn định nhất, không có hiện tượng "ngủ".

## 4. Bắt buộc: đặt domain sau Cloudflare để chống DDoS thật

Rate limiter trong code (`middleware/rateLimiters.js`) chỉ chặn được bot/script
đơn giản. Để chống DDoS tầng mạng thật sự (hàng chục nghìn request/giây):

1. Mua domain, trỏ nameserver về Cloudflare (miễn phí).
2. Thêm bản ghi DNS trỏ về IP/URL server bạn deploy, bật "Proxied" (đám mây cam).
3. Khi bị tấn công, vào Cloudflare → Security → bật **"I'm Under Attack Mode"**.
4. Trong Cloudflare → Security → WAF, bật rate limiting rule thêm một lớp nữa.

Nếu không qua Cloudflare, `trust proxy` trong `server.js` cần điều chỉnh lại
theo proxy bạn dùng, nếu không rate limiter và tính năng khóa key theo IP sẽ
không nhận đúng địa chỉ IP thật của người dùng.

## 5. Kết nối frontend (file HTML demo) với backend thật

File demo HTML hiện tại lưu toàn bộ dữ liệu trong biến JavaScript (mất khi tắt
tab). Để nối với backend thật, các hàm JS cần đổi từ sửa trực tiếp biến `state`
sang gọi `fetch()` tới các endpoint dưới đây, ví dụ:

```javascript
const res = await fetch("https://your-backend.onrender.com/api/auth/login", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ username, password }),
});
const data = await res.json();
if (data.token) localStorage.setItem("token", data.token); // lưu token để gọi API sau
```

Mọi request tới endpoint cần đăng nhập phải đính kèm header:
```javascript
headers: { "Authorization": "Bearer " + localStorage.getItem("token") }
```

## 6. Danh sách API

| Method | Endpoint | Quyền | Mô tả |
|---|---|---|---|
| POST | `/api/auth/register` | công khai | Đăng ký (có honeypot + giới hạn IP) |
| POST | `/api/auth/login` | công khai | Đăng nhập (khóa tạm sau 5 lần sai) |
| GET | `/api/auth/me` | đăng nhập | Thông tin tài khoản hiện tại |
| GET | `/api/accounts` | công khai | Danh sách acc đang bán |
| POST | `/api/accounts/:id/buy` | đăng nhập | Mua acc (transaction an toàn) |
| POST | `/api/accounts` | admin | Thêm acc mới |
| DELETE | `/api/accounts/:id` | admin | Xóa acc |
| POST | `/api/deposits` | đăng nhập | Gửi yêu cầu nạp tiền |
| GET | `/api/deposits` | admin | Xem tất cả yêu cầu nạp |
| POST | `/api/deposits/:id/approve` | admin | Duyệt nạp tiền |
| POST | `/api/deposits/:id/reject` | admin | Từ chối |
| POST | `/api/admin/users/:username/adjust-balance` | admin | Cộng/trừ tiền tay |
| POST | `/api/admin/users/:username/ban` | admin | Khóa tài khoản (kèm lý do + thời hạn) |
| POST | `/api/admin/users/:username/unban` | admin | Mở khóa |
| GET | `/api/admin/users` | admin | Danh sách thành viên |
| POST | `/api/admin/notifications` | admin | Gửi thông báo (all hoặc riêng user) |
| GET | `/api/admin/notifications/mine` | đăng nhập | Thông báo của tôi |
| GET/POST/DELETE | `/api/admin/events` | tùy | Sự kiện vượt link |
| POST | `/api/admin/keys` | admin | Tạo key redeem |
| POST | `/api/admin/keys/redeem` | đăng nhập | Nhập key (khóa theo IP thật) |
| GET/PUT | `/api/admin/site-config` | tùy | Banner, thông báo hằng ngày, bảo trì |
| GET | `/api/game/kc-packages` | công khai | Danh sách gói nạp KC (50k=1060KC...) |
| POST | `/api/game/kc-topup` | đăng nhập | Gửi yêu cầu nạp KC qua ID (admin tự nạp ngoài) |
| GET/POST | `/api/game/kc-topup/:id/approve\|reject` | admin | Duyệt/từ chối yêu cầu nạp KC |
| POST | `/api/game/kc-withdraw` | đăng nhập | Gửi yêu cầu rút KC |
| POST | `/api/game/kc-withdraw/:id/approve\|reject` | admin | Duyệt rút KC (trừ kcBalance) |
| POST | `/api/game/robux-withdraw` | đăng nhập | Gửi yêu cầu rút Robux qua Gamepass |
| POST | `/api/game/robux-withdraw/:id/approve\|reject` | admin | Xác nhận đã mua Gamepass |
| GET | `/api/game/lootboxes` | công khai | Danh sách túi mù (KHÔNG lộ tỉ lệ %) |
| GET | `/api/game/lootboxes/admin` | admin | Danh sách túi mù kèm đầy đủ tỉ lệ |
| POST | `/api/game/lootboxes` | admin | Tạo túi mù (chọn acc + tỉ lệ %, tổng phải =100) |
| POST | `/api/game/lootboxes/:id/open` | đăng nhập | Mở túi mù (random ở server, không lộ kết quả tính toán) |
| GET | `/api/game/spin-wheels` | công khai | Danh sách vòng quay (KHÔNG lộ tỉ lệ %) |
| GET | `/api/game/spin-wheels/admin` | admin | Danh sách vòng quay kèm đầy đủ tỉ lệ |
| POST | `/api/game/spin-wheels` | admin | Tạo vòng quay (từng ô KC/Robux + tỉ lệ %) |
| POST | `/api/game/spin-wheels/:id/spin` | đăng nhập | Quay (random ở server) |

## 8. Về bảo mật tài khoản admin trong bản demo HTML

Bản demo HTML (`sicila-store-v3.html`) chạy hoàn toàn trong trình duyệt — mọi
dòng code, kể cả mật khẩu admin, nằm trong file mà ai cũng xem được qua "View
Page Source". Không có cách nào giấu bí mật thật sự trong kiến trúc này. Demo
chỉ băm mật khẩu bằng SHA-256 không salt để tránh in thẳng chữ mật khẩu ra —
đây KHÔNG phải bảo mật thật, chỉ che một lớp mỏng.

Bảo mật mật khẩu **đúng nghĩa** chỉ có ở backend thật trong thư mục này:
mật khẩu được hash bằng bcrypt với salt ngẫu nhiên cho mỗi user (xem
`routes/auth.js`), và việc so khớp diễn ra 100% ở server — trình duyệt của
ai cũng không bao giờ nhận được hash để dò ngược. Khi chạy thật, luôn dùng
backend này, không dùng bản demo HTML cho sản xuất thật.

## 7. Về "thêm tính năng không cần code"

Không có cách nào để một hệ thống tự sinh ra tính năng hoàn toàn mới mà không
cần lập trình — mỗi tính năng (ban, key, banner...) là logic thật sự phải code.
Cái `site-config` ở trên làm được là **bật/tắt các tính năng có sẵn** (banner
ảnh, thông báo hằng ngày, chế độ bảo trì) qua API thay vì sửa code — đây là mô
hình thực tế các shop thật dùng ("feature flags"), không phải phép màu "không
cần code nữa". Tính năng mới thật sự vẫn cần quay lại sửa code.
