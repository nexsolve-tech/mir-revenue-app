# Live Deployment Guide (GitHub + Vercel)

This app keeps your codebase in **GitHub** (`https://github.com/nexsolve-tech/mir-revenue-app`) and runs on **Vercel** (`dist/` React SPA + `api/` Serverless Functions) using your **mir-mosaic.com Google Sheet Service Account** directly — no Google Apps Script `"Anyone"` permission required.

---

## 1. Environment Variables in Vercel

When importing `nexsolve-tech/mir-revenue-app` on [vercel.com](https://vercel.com), open **Environment Variables** and add:

- `GSHEET_SPREADSHEET_ID`: `1NrC34nCRfS81dI5CoSZGN0KGZQ4CCkIZ27kdfbglAA0`
- `GSHEET_SERVICE_ACCOUNT_JSON`: paste the full JSON content of your local `.gsheet-credentials.json`
- `ALLOWED_DOMAINS`: `mir-mosaic.com` *(comma-separated if adding a 2nd company domain)*
- `ENFORCE_DOMAIN_WHITELIST`: `true`
- *(Optional for Step 4 live carrier tracking)*: `UPS_CLIENT_ID`, `UPS_CLIENT_SECRET`, `UPS_ENV`, `FEDEX_CLIENT_ID`, `FEDEX_CLIENT_SECRET`, `FEDEX_ENV`

Click **Deploy** to get your live HTTPS login URL (e.g., `https://mir-revenue-app.vercel.app`).
