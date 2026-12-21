# Pharmacy Manager

An offline-first pharmacy management app for small pharmacies to track medicines, FEFO batches, expiry dates, barcode lookup, multi-item checkout receipts, purchase orders, customer credit tabs, expenses, end-of-day cash reconciliation, and profit reports.

## What's new in 3.2.0

- **Staff accounts:** each person signs in with their own PIN and a role (Admin, Manager, Staff). Wrong PINs trigger a growing lockout, and the app locks itself when idle.
- **Approvals:** Staff can ask an Admin or Manager to approve price edits, large discounts, refunds and other sensitive actions on the spot.
- **Activity log:** every sale, refund, stock change, price edit and sign-in is recorded with who did it. Searchable and exportable to CSV.
- **Safer backups:** password-encrypted backup files, automatic daily snapshots kept on the device, a preview before restoring, and a safety copy taken before every restore.
- **WhatsApp:** send receipts to customers and polite debt reminders to credit customers.
- **Debt aging:** credit balances grouped by age (0–30, 31–60, 61–90, 90+ days).
- **Change due:** enter cash received at checkout to see the change to give back.

Existing installs keep working as before. Staff accounts switch on only after the owner sets one up in **Settings → Staff accounts**.

## Download the Android App (`.apk`) from GitHub

1. Push this repository to GitHub (branch `main`).
2. Open your repository's **Actions** tab and wait for **Build Android APK** to finish (or click **Run workflow** to trigger manually).
3. Go to the **Releases** tab and download **`Pharmacy-Manager-v3.2.0.apk`** directly (also available under the workflow's **Artifacts**).
4. Open the `.apk` on your Android phone to install it.

## Optional: Publish Web / PWA from GitHub Pages

1. Open your repository **Settings → Pages**.
2. Set **Source** to **GitHub Actions**.
3. The included workflow (`.github/workflows/deploy-pages.yml`) will publish the web app to `https://<your-username>.github.io/<repo-name>/`.

## Local Development

```bash
npm install
npm run dev
npm test
```

## Build & Sync Android

```bash
npm run build
npx cap sync android
```