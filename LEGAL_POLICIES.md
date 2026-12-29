# My Pharmacy — Legal Policies, Compliance & User Protection

- **App Name:** My Pharmacy
- **Developer / Brand:** JustSoft
- **Platform:** Android APK / Local Web App (and separate Python/Flask/SQLite builds if used)
- **Database:** 100% offline local storage (`pharmacy.db` SQLite in Flask builds; local device storage in the React/Capacitor Android APK)
- **Target Country:** Ghana
- **Effective Date:** December 27, 2026
- **Policy Version:** `2026.1`
- **Support Email:** `tettehjustice2010@gmail.com`
- **Support Phone / WhatsApp:** `0535693643` (`+233 53 569 3643`)
- **License / Payment Model:** Free Edition or Paid License (One-Time / Annual, as applicable)
- **Refund Window:** 14 calendar days (for paid licenses)
- **Copyright:** © 2026 JustSoft. All rights reserved.

---

## 1. Privacy Policy

**Effective Date:** December 27, 2026 · **Policy Version:** 2026.1

1. **100% Offline Local Storage:** All inventory, FEFO batches, expiry dates, barcodes, supplier costs, purchase orders, sales receipts, discounts, profit calculations, operating expenses, credit ledgers, and pharmacy settings are stored exclusively on your own device. JustSoft operates zero cloud servers and transmits zero data over the internet.
2. **Zero Collection, Sharing, or Tracking:** JustSoft cannot access, view, collect, sell, rent, trade, or share any business or customer records. There is no telemetry, analytics, crash reporting, or advertising SDK in the App. One-time device activation is fully offline: the App generates a random device code (not tied to phone hardware, SIM, or identity) that is shared only if you manually send it to JustSoft to receive an activation key.
3. **Ghana Data Protection Act, 2012 (Act 843):** If you enter customer or patient personal data (names, phone numbers, credit tab balances, or prescription notes), **the pharmacy owner/operator acts as the Data Controller**. JustSoft is strictly the offline software tool provider with no access to your database. Treat health/prescription notes as sensitive personal data, obtain required consent/notice, honor local access/correction/deletion requests, and comply with the Data Protection Commission of Ghana.
4. **Minimal Permissions:** Local storage for app records and file picker/download strictly when you export or restore a backup. No harvesting of contacts, GPS, call logs, microphone, or background camera data.
5. **Device Security, Retention & Disposal:** You control data retention and must secure your device (lock screen PIN/password/biometrics plus the built-in JustSoft PIN lock for shared counter devices). Back up regularly and wipe app storage before selling, repairing, or discarding a device.
6. **Data Breach Responsibility:** Because JustSoft holds no copy of your database, lost/stolen/compromised device incidents must be managed directly by the pharmacy owner (including notifying the Data Protection Commission of Ghana if required under Act 843).

**Privacy Contact:** `tettehjustice2010@gmail.com` | `0535693643` (`+233 53 569 3643`)

---

## 2. Terms of Service & End User License Agreement (EULA)

**Effective Date:** December 27, 2026 · **Policy Version:** 2026.1

1. **License Grant:** JustSoft grants a limited, non-exclusive, non-transferable, revocable license to use the App solely to manage your authorized pharmacy, over-the-counter chemical shop, or retail medicine business in Ghana.
2. **Ownership:** **You own 100% of your business data.** **JustSoft owns 100% of the source code, architecture, design, documentation, trademarks, branding, and future updates.**
3. **Acceptable Use:** You may **not** copy, clone, modify, reverse-engineer, decompile, disassemble, bypass security/licensing, resell, sublicense, share license keys, or use the App for prohibited, unapproved, expired, or counterfeit medicines or controlled substances.
4. **Shared Counter Devices:** Pharmacy owners/managers are responsible for all staff actions on shared devices and should enable the built-in local PIN lock.
5. **Automatic Termination:** Violating these terms automatically terminates your license. You may export your own business data (JSON/CSV) before uninstalling.
6. **Force Majeure, Severability & Entire Agreement:** JustSoft is not liable for OS/browser vendor updates, hardware faults, power outages, or external disruptions. If one clause is held unenforceable, the remaining terms remain in force.
7. **Governing Law & Disputes:** Republic of Ghana. Both parties agree to attempt 30 days of good-faith informal resolution via `tettehjustice2010@gmail.com` / `0535693643` before formal proceedings in competent Ghanaian courts.

---

## 3. Disclaimer, Indemnification & Limitation of Liability

**Effective Date:** December 27, 2026

1. **"As Is" & "As Available":** Provided without warranties of any kind (express or implied).
2. **Not Medical, Tax, or Legal Advice:** Strictly an offline record-keeping tool. Does not check dosages, drug interactions, or prescription validity, and does not replace GRA-approved tax invoicing or qualified legal/accounting advice.
3. **No Liability for Data Loss:** Not liable for lost/stolen/damaged devices, accidental deletion of app storage or `pharmacy.db`, OS updates, factory resets, malware, power failures, or lack of backups.
4. **User Verification Duty:** You must independently verify physical stock counts, batches, expiry dates, wholesale/retail prices, discounts, profit calculations, credit balances, cash counts, and receipts.
5. **Ghana Regulatory Compliance:** You are responsible for complying with the **Pharmacy Council**, **Food and Drugs Authority (FDA)**, **Ghana Revenue Authority (GRA)**, and **Data Protection Commission (Act 843)**.
6. **Indemnification:** You agree to indemnify and hold JustSoft harmless from claims, fines, patient disputes, or damages arising from dispensing errors, expired/unapproved/counterfeit goods, regulatory breaches, or improper handling of customer personal data.
7. **Liability Cap:** Capped at the license fee actually paid in the preceding 12 months, or **GHS 0.00** if free.

---

## 4. Support, Updates & Refund Policy

**Effective Date:** December 27, 2026

- **Email:** `tettehjustice2010@gmail.com`
- **Phone / WhatsApp:** `0535693643` (`+233 53 569 3643`)
- **Payment Model:** Free Edition or Paid License (One-Time / Annual, as applicable)
- **Support Scope:** Reasonable-effort support during Ghana business hours (GMT) for reproducible install/launch/critical bugs and built-in feature questions. Does not cover remote data recovery, forgotten PIN resets, malware damage, hardware/printer setup, or custom modifications.
- **Updates & Discontinuation:** Updates/upgrades may be free or paid at JustSoft's discretion. Installed offline copies continue running even if future updates end.
- **Refunds:** Paid digital licenses are **final and non-refundable** once delivered, unless the App fails to install or launch on a supported device and cannot be resolved within **14 calendar days** of your written report to `tettehjustice2010@gmail.com`.

---

## 5. Security & Ghana Compliance Checklist

- Enable device lock screen (PIN, password, or biometrics) on every counter phone/tablet.
- Enable the built-in **JustSoft PIN lock** in Settings (protects refunds, Settings, deletions, and cash close).
- Export a weekly off-device **JSON backup** (USB drive, laptop, or secure secondary storage) and test restores periodically.
- Physically cross-check FEFO expiry alerts against shelves.
- Keep Pharmacy Council, FDA, GRA, and Act 843 records compliant independently.
- Wipe app storage before selling, repairing, or discarding any device.

---

## 6. In-App Integration Checklist (Completed)

- [x] **First-Launch Agreement Screen** (`src/components/LegalViews.tsx`) with policy highlights, save-copy button, versioned re-acceptance (`2026.1`), and required checkbox: *"I have read and agree to the JustSoft Terms of Service, Privacy Policy, and Disclaimer."*
- [x] **Offline About & Legal Center** (`AboutLegalSheet`) with 6 tabs: Privacy, Terms & EULA, Disclaimer, Support, Security (with live PIN lock status), and Credits/Changelog + clickable email/phone links + `.txt` export.
- [x] **Receipt Footer Note** (`ReceiptSheet`): *"Powered by JustSoft — Please verify items and expiry dates upon purchase."*
- [x] **Backup Reminder Banner** in Settings with direct **Back up now** action.
