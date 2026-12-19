# Pharmacy Manager

An offline-first pharmacy management app for small pharmacies to track medicines, FEFO batches, expiry dates, barcode lookup, multi-item checkout receipts, purchase orders, customer credit tabs, expenses, end-of-day cash reconciliation, and profit reports.

## Download the Android App (`.apk`) from GitHub

1. Push this repository to GitHub (branch `main`).
2. Open your repository's **Actions** tab and wait for **Build Android APK** to finish (or click **Run workflow** to trigger manually).
3. Go to the **Releases** tab and download **`Pharmacy-Manager-v3.1.0.apk`** directly (also available under the workflow's **Artifacts**).
4. Open the `.apk` on your Android phone to install it.

## Optional: Publish Web / PWA from GitHub Pages

1. Open your repository **Settings → Pages**.
2. Set **Source** to **GitHub Actions**.
3. The included workflow (`.github/workflows/deploy-pages.yml`) will publish the web app to `https://<your-username>.github.io/<repo-name>/`.

## Local Development

```bash
npm install
npm run dev
```

## Build & Sync Android

```bash
npm run build
npx cap sync android
```