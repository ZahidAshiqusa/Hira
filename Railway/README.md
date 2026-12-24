# HIRA ULFAT STUDIO — Railway WhatsApp Bot & API Server

Standalone Node.js (Baileys + Express) deployment package inside `/Railway` using **GitHub only** (`GITHUB_TOKEN` + `GITHUB_REPO`) for persistent **Orders** (`data/orders.json`), **Clients** (`data/clients.json`), and **WhatsApp Sessions** (`data/whatsapp-session.json`) — no Supabase, no PostgreSQL, no `DATABASE_URL`, and no Railway Volume required.

## Deploy on Railway (GitHub Storage Only)

1. **Create a Private GitHub Data Repository**
   - Create or use a **private** GitHub repository (strongly recommended because it stores WhatsApp session credentials in `data/whatsapp-session.json`).
   - Generate a GitHub Personal Access Token (`GITHUB_TOKEN`) with **Contents: Read and write** permission on that repo.
2. **Create Railway Service**
   - Connect your GitHub repo in Railway.
   - In **Settings → General**, set **Root Directory** to `Railway` (Railway detects `Dockerfile` and `railway.json` automatically).
3. **Add Environment Variables** in Railway (**Variables**):
   - `GITHUB_TOKEN` — GitHub token with repository **Contents** read/write permission
   - `GITHUB_REPO` — `owner/repo` (private repo storing `data/orders.json`, `data/clients.json`, and `data/whatsapp-session.json`)
   - `ADMIN_USERNAME` — same as your website
   - `ADMIN_PASSWORD` — same as your website
   - `ADMIN_SESSION_SECRET` — same as your website
   - `ADMIN_WHATSAPP_NUMBER` — studio number receiving order alerts (default `923044541401`)
   - `WHATSAPP_API_SECRET` — optional secret for `x-whatsapp-api-secret` server-to-server calls
   - `ALLOWED_ORIGIN` — optional website origin for browser CORS allowlist
4. **Link WhatsApp Once**
   - Open `https://<your-railway-domain>/pair`, sign in with `ADMIN_USERNAME` / `ADMIN_PASSWORD`, and link via **QR Code** or **8-digit Pairing Code**.
   - Your WhatsApp auth credentials & Signal keys save directly to `data/whatsapp-session.json` in your GitHub repo and persist across every Railway redeploy or restart.
5. **Connect Website**
   - Set `RAILWAY_BOT_URL=https://<your-railway-domain>` in your website's environment variables.

## Features

- **Interactive Selector Menu (`single_select`)**: All 11 website services grouped into Logo Packages, Design Services, and Web & Typing (including Image Restoration, Image Edit, Business Websites `₨ 5,000`, and WhatsApp Bot `₨ 1,000`).
- **Direct WhatsApp Orders (No OTP)**: 7-step guided flow with style selector, sample photo upload, customer receipt, admin WhatsApp alert, and GitHub storage sync.
- **Hidden `.play` Command**: `.play <song or YouTube URL>` downloads MP3 audio silently without appearing in the menu.
- **Full API Parity**: OTP request/verify, admin login/status/sync, orders & clients CRUD, plus WhatsApp pairing, send-menu, send-message, and send-receipt controls.
