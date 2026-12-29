# My Pharmacy

An offline-first pharmacy management app for small pharmacies to track medicines, FEFO batches, expiry dates, barcode lookup, multi-item checkout receipts, purchase orders, customer credit tabs, expenses, end-of-day cash reconciliation, and profit reports.

## Download the Android App (`.apk`) from GitHub

1. Push this repository to GitHub (branch `main`).
2. Open your repository's **Actions** tab and wait for **Build Android APK** to finish (or click **Run workflow** to trigger manually).
3. Go to the **Releases** tab and download **`My-Pharmacy-v3.3.0.apk`** directly (also available under the workflow's **Artifacts**).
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

## Device activation lock (owner only)

New installs show an activation screen with a device code (e.g. `MP-7K4QX-29XDB`). Only the owner
can turn that code into an activation key. Everything works offline and nothing is sent from the
device. Phones that already had pharmacy data when this was added are activated automatically.

The lock is **off** until you add your public key.

### Switch it on (once)

1. Open `tools/activation-keygen.html` directly in a browser (double-click it, or open it on your
   phone). It works offline.
2. Press **Create my keys**. A file named `my-pharmacy-PRIVATE-activation-key.json` downloads.
   Keep it safe in two places (for example a USB drive and a private cloud folder). **Never commit
   it or share it.** If you lose it you cannot activate new devices.
3. Copy the public key the tool shows into `src/lib/activationKey.ts` and push to `main`.

### Activate a customer's device

1. The customer sends you the device code from the activation screen (it has a WhatsApp button).
2. Open the tool, load your private key file, paste the code and press **Make activation key**.
3. Send them the key (**Copy WhatsApp message**). They paste it and press **Activate**.

Keys only work for the device code they were made for. Reinstalling the app or clearing its data
creates a new device code, which needs a new key. This deters casual copying of the APK; a
determined programmer with the source code could still remove the check, so keep the repository
private.

## Release signing (do this once)

Android only lets a phone **update** an app if the new APK is signed with the **same key** as the installed one. Without a saved key, every GitHub build gets a new throwaway debug key, so users must uninstall (and lose their data) to update.

The build workflow signs a proper release APK automatically when these repository secrets exist (Settings → Secrets and variables → Actions):

| Secret | Value |
| --- | --- |
| `MY_PHARMACY_KEYSTORE_BASE64` | the keystore file, base64-encoded |
| `MY_PHARMACY_KEYSTORE_PASSWORD` | keystore password |
| `MY_PHARMACY_KEY_ALIAS` | key alias |
| `MY_PHARMACY_KEY_PASSWORD` | key password |

Keep an offline copy of the keystore and passwords. If they are lost you can never ship an update to existing installs.

## Third-party notices

`public/third-party-notices.txt` holds the license texts of the open-source packages shipped in the app. Regenerate it after changing dependencies: `node tools/generate-third-party-notices.mjs`.

## License

Copyright (c) 2026 JustSoft. All rights reserved. This is proprietary software; see [LICENSE](LICENSE).
