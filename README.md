# Pharmacy Manager

An offline-first pharmacy management app for small pharmacies to track medicines, FEFO batches, expiry dates, barcode lookup, multi-item checkout receipts, purchase orders, customer credit tabs, expenses, end-of-day cash reconciliation, and profit reports.

## Download the Android App (`.apk`) from GitHub

1. Push this repository to GitHub (branch `main`).
2. Open your repository's **Actions** tab and select **Build Android APK**.
3. Wait for the workflow to finish (or click **Run workflow** to trigger manually).
4. Scroll to **Artifacts** and download **Pharmacy-Manager-APK**.
5. Unzip it to get `Pharmacy-Manager.apk`, transfer/open it on your Android phone, and install it.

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