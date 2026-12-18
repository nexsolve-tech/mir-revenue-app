# GitHub Pages + Live Google Sheet Setup Guide

This setup hosts your frontend **100% on GitHub Pages** (`https://nexsolve-tech.github.io/mir-revenue-app/`) using **Google Sheets + Google Apps Script Web App** as the live database (no Render/server needed).

---

## Step 1: Enable Apps Script Web App in Your Google Sheet (2 minutes)

1. Open your Google Sheet (`1NrC34nCRfS81dI5CoSZGN0KGZQ4CCkIZ27kdfbglAA0`).
2. Click **Extensions → Apps Script**.
3. Delete any code inside `Code.gs`, copy everything from **[google-apps-script/MIR_Revenue_Backend.gs](google-apps-script/MIR_Revenue_Backend.gs)**, and paste it in. Click **Save**.
4. Click **Deploy → New deployment**:
   - Type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone** (required so the GitHub Pages browser app can call it directly)
5. Authorize the Google permissions popup when prompted, then copy the generated **Web App URL** (ends in `/exec`).

---

## Step 2: Push Code & Enable GitHub Pages

1. Push your repository to `main`:
   ```powershell
   git push -u origin main
   ```
2. On GitHub (`https://github.com/nexsolve-tech/mir-revenue-app`):
   - Go to **Settings → Pages** → under **Build and deployment → Source**, choose **GitHub Actions**.
   - *(Recommended for zero per-user setup)* Go to **Settings → Secrets and variables → Actions → Variables → New repository variable**:
     - Name: `VITE_GSHEET_WEB_APP_URL`
     - Value: paste your Apps Script `/exec` URL.
3. Wait ~1 minute for the **Deploy to GitHub Pages** workflow in the **Actions** tab to finish. Your live URL will be:
   **`https://nexsolve-tech.github.io/mir-revenue-app/`**

---

## Step 3: Share with Team Users

- If you set `VITE_GSHEET_WEB_APP_URL` in GitHub Variables, simply share **`https://nexsolve-tech.github.io/mir-revenue-app/`** — every user will automatically connect to the live Google Sheet on load/login.
- Or log in as Admin → **Schema & Google Sheet Sync** → choose **Apps Script Web App URL**, paste your `/exec` URL, click **Save URL Settings**, and click **Copy Team Login Link** to share a pre-connected link.
