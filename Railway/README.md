# HIRA ULFAT STUDIO — Railway WhatsApp Bot & API Server

Standalone Node.js (Baileys + Express) deployment package inside `/Railway` using **Supabase** for persistent WhatsApp sessions (no Railway Volume required) and **GitHub** for persistent Orders & Clients data (`data/orders.json` and `data/clients.json`).

## Deploy on Railway (No Volume Needed)

1. **Create Supabase Session Table**
   - Open your Supabase project → **SQL Editor**.
   - Paste and run `supabase/schema.sql`. This creates `public.whatsapp_auth_sessions` with Row Level Security enabled (server-side service role key only).
2. **Create Railway Service**
   - Connect your GitHub repo in Railway.
   - In **Settings → General**, set **Root Directory** to `Railway` (Railway detects `Dockerfile` and `railway.json` automatically).
3. **Add Environment Variables** in Railway (**Variables**):
   - `SUPABASE_URL` — your Supabase project URL (`https://xxxx.supabase.co`)
   - `SUPABASE_SERVICE_ROLE_KEY` — your Supabase `service_role` key (server-side only, never share publicly)
   - `SUPABASE_SESSION_TABLE` — optional (default `whatsapp_auth_sessions`)
   - `SUPABASE_SESSION_ID` — optional (default `primary`)
   - `GITHUB_TOKEN` — GitHub token with repository **Contents** read/write permission
   - `GITHUB_REPO` — `owner/repo` for `data/orders.json` and `data/clients.json`
   - `ADMIN_USERNAME` — same as your website
   - `ADMIN_PASSWORD` — same as your website
   - `ADMIN_SESSION_SECRET` — same as your website
   - `ADMIN_WHATSAPP_NUMBER` — studio number receiving order alerts (default `923044541401`)
   - `WHATSAPP_API_SECRET` — optional secret for `x-whatsapp-api-secret` server-to-server calls
   - `ALLOWED_ORIGIN` — optional website origin for browser CORS allowlist
4. **Link WhatsApp Once**
   - Open `https://<your-railway-domain>/pair`, sign in with `ADMIN_USERNAME` / `ADMIN_PASSWORD`, and link via **QR Code** or **8-digit Pairing Code**.
   - Your WhatsApp auth credentials & Signal keys save directly to Supabase and persist across every Railway redeploy or restart.
5. **Connect Website**
   - Set `RAILWAY_BOT_URL=https://<your-railway-domain>` in your website's environment variables.

## Features

- **Interactive Selector Menu (`single_select`)**: All 8 website services grouped into Logo Packages, Design Services, and Web & Typing with PKR (`₨`) pricing.
- **Direct WhatsApp Orders (No OTP)**: 7-step guided flow with style selector, sample photo upload, customer receipt, admin WhatsApp alert, and GitHub storage sync.
- **Hidden `.play` Command**: `.play <song or YouTube URL>` downloads MP3 audio silently without appearing in the menu.
- **Full API Parity**: OTP request/verify, admin login/status/sync, orders & clients CRUD, plus WhatsApp pairing, send-menu, send-message, and send-receipt controls.
