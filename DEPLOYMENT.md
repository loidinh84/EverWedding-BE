# Hướng dẫn Triển khai Cloud HTTPS & Neon PostgreSQL (EW-96)

Tài liệu này hướng dẫn triển khai **EverWedding-BE** cùng **Neon PostgreSQL (SSL)** lên hạ tầng Cloud công khai (HTTPS) và thiết lập **Auto Backup** hàng ngày.

---

## 1. Chuẩn bị Neon PostgreSQL (Cloud SSL + PITR)

1. Mở [Neon Console](https://console.neon.tech) → chọn Project `EverWedding` (Region: **AWS Singapore `ap-southeast-1`**).
2. Lấy chuỗi kết nối **Pooled connection** có bật TLS:
   ```text
   postgresql://<user>:<password>@<endpoint>-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require
   ```
3. Đồng bộ schema 35 bảng & dữ liệu danh mục chuẩn lên Neon (chạy 1 lần khi thay đổi schema):
   ```bash
   npm run db:push
   npm run seed
   ```
4. Neon tự động cung cấp **Point-in-Time Recovery (PITR)** và **Database Branching** (khôi phục theo mốc thời gian trực tiếp trong mục **Restore / Branches** trên Neon Console).

---

## 2. Triển khai EverWedding-BE lên Render Cloud (HTTPS tự động)

Repo đã tích hợp sẵn [render.yaml](./render.yaml) (Blueprint) và `postinstall: prisma generate`.

### Cách 1: Deploy bằng Blueprint (`render.yaml`)
1. Vào [Render Dashboard](https://dashboard.render.com) → **New +** → **Blueprint**.
2. Chọn repository `loidinh84/EverWedding-BE` (nhánh `main`).
3. Render tự đọc cấu hình từ `render.yaml`:
   - **Region:** Singapore
   - **Build Command:** `npm ci && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
   - **HTTPS / TLS:** Render tự cấp chứng chỉ Let's Encrypt HTTPS và chuyển hướng HTTP → HTTPS.
4. Điền các biến môi trường bí mật (`sync: false`):
   - `DATABASE_URL`: chuỗi Neon Pooled SSL
   - `FRONTEND_URL`: `https://<your-fe-domain>.vercel.app` *(không có `/` ở cuối)*
   - `CORS_ORIGINS`: danh sách origin được phép, ngăn cách bằng dấu phẩy *(vd `https://<your-fe-domain>.vercel.app`)*
   - `PUBLIC_API_URL`: `https://<your-be-service>.onrender.com` *(Swagger Docs tự nhận động từ biến này hoặc `RENDER_EXTERNAL_URL`)*
   - `JWT_SECRET`, `JWT_RESET_SECRET`
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
   - `SMTP_USER`, `SMTP_PASS`
   - `OPENAI_API_KEY`

### Cách 2: Deploy bằng Docker lên VPS / Railway / Cloud Run
```bash
docker build -t everwedding-be:1.0.0-rc .
docker run -d --name everwedding-be -p 5000:5000 --env-file .env everwedding-be:1.0.0-rc
```
*(Đặt sau reverse proxy Nginx / Caddy để cấp chứng chỉ HTTPS tự động; ứng dụng đã bật `trust proxy` và header `Strict-Transport-Security`.)*

---

## 3. Kết nối Frontend (Vercel) với Backend HTTPS

Trên **Vercel Dashboard → EverWedding-FE → Settings → Environment Variables**:
- `VITE_API_URL` = `https://<your-be-service>.onrender.com`
- `VITE_API_BASE_URL` = `https://<your-be-service>.onrender.com/api`

Sau đó **Redeploy** bản Production trên Vercel.

---

## 4. Sao lưu tự động Neon PostgreSQL (Auto Backup)

Hệ thống hỗ trợ song song **2 lớp sao lưu**:
1. **Sao lưu tự động hàng ngày trên GitHub Actions** ([neon-backup.yml](./.github/workflows/neon-backup.yml)):
   - Vào GitHub Repo `EverWedding-BE` → **Settings → Secrets and variables → Actions → New repository secret**:
     - Name: `DATABASE_URL`
     - Value: chuỗi Neon PostgreSQL SSL.
   - Workflow tự chạy mỗi ngày lúc **02:00 giờ Việt Nam** (`19:00 UTC`), xuất toàn bộ 35 bảng ra file nén `.json.gz` kèm mã kiểm tra SHA-256 và lưu Artifact **30 ngày** (có thể bấm **Run workflow** bất kỳ lúc nào).
2. **Sao lưu thủ công tại máy / VPS**:
   ```bash
   npm run db:backup
   ```
   File nén được lưu tại `backups/neon-backup-<timestamp>.json.gz` *(đã được `.gitignore`, tự dọn file cũ hơn `BACKUP_RETENTION_DAYS` ngày)*.

---

## 5. Kiểm thử xác minh sau khi Deploy HTTPS

Chạy lệnh sau để kiểm tra đồng loạt HTTPS, HSTS, Security Headers, kết nối Neon DB, Swagger OpenAPI 3.0 và CORS:

```bash
npm run deploy:verify -- --url=https://<your-be-service>.onrender.com --origin=https://<your-fe-domain>.vercel.app
```
