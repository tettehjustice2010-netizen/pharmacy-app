import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Download,
  FileText,
  LifeBuoy,
  Lock,
  Mail,
  Phone,
  Scale,
  ShieldCheck,
  ShieldAlert,
  Square,
  BookOpen,
} from 'lucide-react';
import { APP_VERSION, triggerDownload } from '../lib/pharmacyStore';
import { Card, PrimaryButton, SecondaryButton, Sheet } from './ui';

export const LEGAL_ACCEPTED_STORAGE_KEY = 'justsoft_legal_accepted_v1';
export const LEGAL_VERSION = '2026.1';

export const LEGAL_CHECKBOX_LABEL =
  'I have read and agree to the JustSoft Terms of Service, Privacy Policy, and Disclaimer.';

export const RECEIPT_FOOTER_NOTE =
  'Powered by JustSoft — Please verify items and expiry dates upon purchase.';

export const LEGAL_META = {
  appName: 'My Pharmacy',
  brand: 'JustSoft',
  country: 'Ghana',
  effectiveDate: 'December 27, 2026',
  legalVersion: LEGAL_VERSION,
  supportEmail: 'tettehjustice2010@gmail.com',
  supportPhone: '0535693643',
  supportPhoneIntl: '+233 53 569 3643',
  paymentModel: 'Free Edition or Paid License (One-Time / Annual, as applicable)',
  refundWindowDays: '14',
  copyrightYear: '2026',
} as const;

export type LegalTab =
  | 'privacy'
  | 'terms'
  | 'disclaimer'
  | 'support'
  | 'security'
  | 'notices';

export interface LegalAcceptanceRecord {
  version: string;
  acceptedAt: string;
}

export function readLegalAcceptance(): LegalAcceptanceRecord | null {
  try {
    const raw = window.localStorage.getItem(LEGAL_ACCEPTED_STORAGE_KEY);
    if (!raw) return null;
    if (raw.startsWith('{')) {
      const parsed = JSON.parse(raw) as Partial<LegalAcceptanceRecord>;
      if (parsed && typeof parsed.acceptedAt === 'string') {
        return {
          version: typeof parsed.version === 'string' ? parsed.version : 'legacy',
          acceptedAt: parsed.acceptedAt,
        };
      }
      return null;
    }
    return { version: 'legacy', acceptedAt: raw };
  } catch {
    return null;
  }
}

export function writeLegalAcceptance(): LegalAcceptanceRecord {
  const record: LegalAcceptanceRecord = {
    version: LEGAL_VERSION,
    acceptedAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(LEGAL_ACCEPTED_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // ignore storage quota errors
  }
  return record;
}

interface PolicySection {
  heading: string;
  body: string[];
  bullets?: string[];
}

interface PolicyDoc {
  id: LegalTab;
  title: string;
  shortLabel: string;
  Icon: typeof ShieldCheck;
  sections: PolicySection[];
}

export const LEGAL_DOCS: PolicyDoc[] = [
  {
    id: 'privacy',
    title: 'Privacy Policy',
    shortLabel: 'Privacy',
    Icon: ShieldCheck,
    sections: [
      {
        heading: '1. Effective Date & Scope',
        body: [
          `Effective Date: ${LEGAL_META.effectiveDate} · Policy Version: ${LEGAL_META.legalVersion}`,
          `This Privacy Policy explains how the ${LEGAL_META.appName} ("the App"), developed by ${LEGAL_META.brand}, handles data for pharmacies, over-the-counter chemical shops, and retail medicine businesses in ${LEGAL_META.country}.`,
        ],
      },
      {
        heading: '2. 100% Offline Local Data Storage',
        body: [
          `The App operates entirely offline. All business and customer records — including medicines, FEFO batches, expiry dates, barcodes, purchase orders, supplier costs, stock logs, sales receipts, discounts, profit calculations, operating expenses, customer credit ledgers, and pharmacy settings — are stored exclusively on your own device (in local app storage on web/Android). Android cloud Auto Backup is turned off for this App, so records are not copied to Google Drive; use the App's own backup export to keep copies.`,
          `${LEGAL_META.brand} does not operate cloud servers, remote databases, or sync services for this App and transmits zero data over the internet.`,
        ],
      },
      {
        heading: '3. Zero Data Collection, Sharing, or Tracking',
        body: [
          `${LEGAL_META.brand} cannot access, view, collect, sell, rent, trade, or share any of your business or customer records.`,
        ],
        bullets: [
          'Zero telemetry, behavioral analytics, usage tracking, or crash-reporting beacons.',
          'Zero advertising SDKs, tracking pixels, or device advertising identifiers.',
          'Zero external transmission of inventory, sales volumes, supplier costs, profit margins, or receipts.',
          'JSON backups and CSV spreadsheets are generated locally and remain solely where you choose to save them.',
          'One-time device activation works offline: the App creates a random device code (not linked to your phone hardware, SIM, or identity) that is shared only if you choose to send it to JustSoft to receive an activation key. Nothing is sent automatically.',
        ],
      },
      {
        heading: '4. Ghana Data Protection Act, 2012 (Act 843)',
        body: [
          `If you enter personal or sensitive information about customers or patients (such as names, phone numbers, credit tab balances, or prescription notes), you — the pharmacy owner or operator — act as the Data Controller under Ghana's Data Protection Act, 2012 (Act 843).`,
          `${LEGAL_META.brand} acts strictly as the offline software tool provider and has no access to, custody of, or control over your database.`,
        ],
        bullets: [
          'Obtain any required customer notice or consent before storing personal details.',
          'Treat any health-related or prescription notes as sensitive personal data requiring heightened care.',
          'Handle customer requests to access, correct, or delete their local records directly on your device.',
          'Fulfill any applicable registration or compliance duties with the Data Protection Commission of Ghana.',
        ],
      },
      {
        heading: '5. Android & Browser Permissions',
        body: [
          'The App requests only minimal local capabilities required to function offline:',
        ],
        bullets: [
          'Local storage on the device to save your pharmacy records and settings.',
          'File download and file picker access only when you explicitly export a CSV/JSON backup or restore a backup.',
          'No harvesting of contacts, call logs, GPS location, microphone, or background camera data.',
        ],
      },
      {
        heading: '6. Device Security, Retention & Disposal',
        body: [
          'You control how long records are retained and are solely responsible for securing the device using a lock screen (PIN, password, pattern, or biometric lock) plus the built-in local PIN lock in Settings for shared counter devices.',
          'Before selling, repairing, donating, or discarding a device, export a safe backup if needed and permanently wipe app storage or perform a factory reset.',
        ],
      },
      {
        heading: '7. Data Breach Responsibility',
        body: [
          `Because ${LEGAL_META.brand} holds no copy of your data, any unauthorized access, loss, or theft of your device is an incident under your direct control. Change device passwords/PINs promptly and notify affected parties or the Data Protection Commission of Ghana where required under Act 843.`,
        ],
      },
      {
        heading: '8. Policy Updates & Privacy Contact',
        body: [
          `Updated versions of this Privacy Policy are delivered through app updates with a revised Effective Date and Policy Version. Contact ${LEGAL_META.brand} at ${LEGAL_META.supportEmail} or ${LEGAL_META.supportPhone} (${LEGAL_META.supportPhoneIntl}).`,
        ],
      },
    ],
  },
  {
    id: 'terms',
    title: 'Terms of Service & End User License Agreement (EULA)',
    shortLabel: 'Terms & EULA',
    Icon: FileText,
    sections: [
      {
        heading: '1. Effective Date & Binding Acceptance',
        body: [
          `Effective Date: ${LEGAL_META.effectiveDate} · Policy Version: ${LEGAL_META.legalVersion}`,
          `By installing, accessing, or using the ${LEGAL_META.appName} ("the App"), you agree to be bound by this Terms of Service & EULA with ${LEGAL_META.brand}. If you do not agree, stop using and uninstall the App.`,
        ],
      },
      {
        heading: '2. License Grant',
        body: [
          `Subject to your compliance with this Agreement and applicable license terms (${LEGAL_META.paymentModel}), ${LEGAL_META.brand} grants you a limited, non-exclusive, non-transferable, revocable license to install and operate the App solely to manage inventory, sales, and records for your authorized pharmacy, over-the-counter chemical shop, or retail business in ${LEGAL_META.country}.`,
        ],
      },
      {
        heading: '3. Ownership of Data vs Software IP',
        body: [
          'Your Business Data: You retain 100% ownership of all inventory records, batches, customer entries, supplier pricing, sales receipts, credit tabs, expenses, and reports you create.',
          `JustSoft Intellectual Property: ${LEGAL_META.brand} retains all rights, title, and interest in the App's source code, software architecture, layout, visual design, documentation, brand name, logos, and future updates.`,
        ],
      },
      {
        heading: '4. Acceptable Use & Prohibited Activities',
        body: ['You agree NOT to:'],
        bullets: [
          'Copy, clone, modify, translate, adapt, or create derivative works of the App.',
          'Reverse-engineer, decompile, disassemble, or attempt to extract source code from the App.',
          'Resell, rent, lease, sublicense, redistribute, or share the App or license keys without written permission from JustSoft.',
          'Bypass any security, PIN lock, or license restriction built into the App.',
          'Use the App for unlawful activities, including storing, tracking, or selling prohibited, unapproved, expired, or counterfeit medicines or controlled substances.',
        ],
      },
      {
        heading: '5. Shared Counter Devices & Staff Accounts',
        body: [
          'If multiple cashiers, dispensers, or staff members use the App on a shared counter device, the pharmacy owner/manager is responsible for all actions taken under that installation, including enabling the local PIN lock to restrict Settings, refunds, medicine deletion, and cash closing.',
        ],
      },
      {
        heading: '6. Automatic Termination & Data Export Right',
        body: [
          'This license terminates automatically if you violate any provision of this Agreement. Upon termination, you must stop using and uninstall the App. Because your records reside strictly on your device, you remain free to export your own business data (JSON backup or CSV files) before uninstalling.',
        ],
      },
      {
        heading: '7. Updates, Force Majeure & Severability',
        body: [
          `${LEGAL_META.brand} is not responsible for interruptions or incompatibilities caused by events beyond its reasonable control, including Android/browser vendor updates, hardware failures, telecom or power outages, malware, or natural events.`,
          'If any provision of this Agreement is held invalid or unenforceable by a court, the remaining provisions continue in full force. Failure to enforce any right is not a waiver of that right. This Agreement constitutes the entire agreement regarding the App.',
        ],
      },
      {
        heading: '8. Governing Law & Dispute Resolution',
        body: [
          `This Agreement is governed by the laws of the Republic of ${LEGAL_META.country}. Before initiating formal legal proceedings, both parties agree to attempt good-faith informal resolution for at least 30 days by contacting ${LEGAL_META.supportEmail} or ${LEGAL_META.supportPhone} (${LEGAL_META.supportPhoneIntl}). Unresolved disputes fall under the jurisdiction of the competent courts of ${LEGAL_META.country}.`,
        ],
      },
    ],
  },
  {
    id: 'disclaimer',
    title: 'Disclaimer, Indemnification & Limitation of Liability',
    shortLabel: 'Disclaimer',
    Icon: AlertTriangle,
    sections: [
      {
        heading: '1. "As Is" & "As Available" Warranty Disclaimer',
        body: [
          `Effective Date: ${LEGAL_META.effectiveDate}`,
          `The ${LEGAL_META.appName} is provided "as is" and "as available" without warranties of any kind, whether express, implied, or statutory — including implied warranties of merchantability, fitness for a particular purpose, accuracy, completeness, uninterrupted availability, or error-free operation.`,
        ],
      },
      {
        heading: '2. Not Medical, Clinical, Tax, or Legal Advice',
        body: [
          'The App is strictly an offline record-keeping and shop-management tool.',
        ],
        bullets: [
          'Not clinical software: it does not verify dosages, drug interactions, allergies, contraindications, or prescription validity. A licensed pharmacist or authorized medicine seller must always make dispensing decisions.',
          'Not accounting or tax software: revenue, cost, expense, and profit totals are operational estimates only. Consult a qualified accountant and use GRA-approved invoicing/tax systems where legally required.',
          'Not legal advice: nothing inside the App replaces counsel from a licensed Ghanaian lawyer or regulator.',
        ],
      },
      {
        heading: '3. No Liability for Data Loss',
        body: [
          `${LEGAL_META.brand} is not liable for any loss, corruption, delay, or unavailability of records in local app storage arising from:`,
        ],
        bullets: [
          'Lost, stolen, dropped, water-damaged, or defective phones, tablets, or computers.',
          'Accidental app uninstallation or clearing browser/app storage.',
          'Operating system updates, factory resets, malware, ransomware, or unauthorized tampering.',
          'Power outages, dead batteries, interrupted writes, or failure to maintain regular backups.',
        ],
      },
      {
        heading: '4. User Verification Responsibility',
        body: [
          'You are solely responsible for independently checking and verifying all physical stock counts, batch numbers, expiration dates, wholesale/cost prices, retail prices, discounts, profit calculations, customer credit balances, cash counts, and receipts before dispensing medicines or finalizing financial transactions.',
        ],
      },
      {
        heading: '5. Ghana Regulatory Compliance',
        body: [
          `You are solely responsible for complying with all applicable laws, licenses, inspections, and reporting rules in ${LEGAL_META.country}, including requirements issued by:`,
        ],
        bullets: [
          'Pharmacy Council, Ghana (premises licensing, pharmacist supervision, and dispensing rules)',
          'Food and Drugs Authority (FDA) Ghana (registered medicines, batch recalls, and expiry control)',
          'Ghana Revenue Authority (GRA) (VAT, levies, tax filing, and official invoicing requirements)',
          'Data Protection Commission, Ghana (Act 843 compliance where personal data is recorded)',
        ],
      },
      {
        heading: '6. Indemnification',
        body: [
          `You agree to indemnify and hold harmless ${LEGAL_META.brand} from any third-party claims, losses, regulatory fines, patient disputes, legal fees, or damages arising out of your misuse of the App, dispensing or pricing errors, sale of expired/unapproved/counterfeit products, failure to comply with Ghanaian law, or improper handling of customer personal data.`,
        ],
      },
      {
        heading: '7. Limitation of Liability',
        body: [
          `To the fullest extent permitted by law, ${LEGAL_META.brand} shall not be liable for any indirect, incidental, special, consequential, or punitive damages, including lost profits, lost sales, reputational harm, regulatory penalties, or business interruption.`,
          `Total cumulative liability of ${LEGAL_META.brand} for any claim related to the App shall not exceed the license fee you actually paid in the 12 months preceding the claim (or GHS 0.00 if the App was provided free of charge).`,
        ],
      },
    ],
  },
  {
    id: 'support',
    title: 'Support, Updates & Refund Policy',
    shortLabel: 'Support',
    Icon: LifeBuoy,
    sections: [
      {
        heading: '1. Support Contacts & Hours',
        body: [
          `Effective Date: ${LEGAL_META.effectiveDate}`,
          `Email: ${LEGAL_META.supportEmail}`,
          `Phone / WhatsApp: ${LEGAL_META.supportPhone} (${LEGAL_META.supportPhoneIntl})`,
          'Support inquiries are handled on a reasonable-effort basis during standard Ghana business hours (GMT). When reporting an issue, please include your app version, device model, Android/browser version, and steps to reproduce the problem.',
        ],
      },
      {
        heading: '2. License / Payment Model',
        body: [
          `Applicable Model: ${LEGAL_META.paymentModel}.`,
          'Exact pricing, license duration, and any renewal or upgrade fees are confirmed at the time of purchase or distribution.',
        ],
      },
      {
        heading: '3. What Support Covers (and Does Not Cover)',
        body: ['Included support:'],
        bullets: [
          'Reproducible installation, launch, crash, or critical functional bugs in the current release.',
          'Clarifying questions about built-in features (backups, PIN lock, FEFO batches, CSV export).',
        ],
      },
      {
        heading: '4. Not Covered by Standard Support',
        body: ['Because the App is 100% offline, JustSoft cannot:'],
        bullets: [
          'Remotely access your phone or recover deleted/unbacked-up records.',
          'Reset or recover a forgotten local PIN lock without clearing app storage.',
          'Cover damage from third-party malware, rooted/modified devices, or unsupported OS versions.',
          'Provide on-site hardware setup, staff training, or custom software modifications unless separately agreed.',
        ],
      },
      {
        heading: '5. Updates & Discontinuation',
        body: [
          `Bug fixes, security updates, and new feature releases may be provided free or as paid upgrades at ${LEGAL_META.brand}'s discretion. Even if future development ends, already-installed offline copies continue working on compatible devices and your data remains exportable.`,
        ],
      },
      {
        heading: '6. Refund Policy',
        body: [
          `Digital software purchases and license fees are final and non-refundable once delivered, EXCEPT where the App demonstrably fails to install or launch on a supported device and ${LEGAL_META.brand} cannot resolve the technical defect within ${LEGAL_META.refundWindowDays} calendar days of your written report to ${LEGAL_META.supportEmail}.`,
          'Refunds do not apply for change of mind, user device loss, forgotten PINs, failure to back up data, or regulatory non-compliance.',
        ],
      },
    ],
  },
  {
    id: 'security',
    title: 'Security & Ghana Compliance Checklist',
    shortLabel: 'Security',
    Icon: ShieldAlert,
    sections: [
      {
        heading: 'Practical Daily Safeguards for Your Pharmacy',
        body: [
          'Use this quick checklist to protect your records, customers, and license on every shift:',
        ],
        bullets: [
          'Device Lock: Turn on PIN, password, or fingerprint lock on every phone/tablet running the App.',
          'JustSoft PIN Lock: Enable the built-in PIN in Settings to protect refunds, settings, deletions, and day closing.',
          'Weekly Off-Device Backups: Export a JSON backup at least weekly and save a copy off the device (USB drive, laptop, or secure secondary storage).',
          'Test Restores Periodically: Confirm your backup files open and restore correctly on a spare device.',
          'Physical Stock & Expiry Checks: Always cross-check FEFO expiry alerts against physical shelves and remove expired stock promptly.',
          'GRA / FDA / Pharmacy Council Readiness: Maintain required official invoices, batch recall logs, and pharmacist supervision independently of this app.',
          'Act 843 Care: Only record customer personal details that are genuinely necessary, and keep the screen facing away from waiting queues.',
          'Safe Disposal: Export a final backup before wiping or replacing a phone/tablet.',
        ],
      },
    ],
  },
  {
    id: 'notices',
    title: 'Ownership, Open-Source Credits & Changelog',
    shortLabel: 'Credits',
    Icon: BookOpen,
    sections: [
      {
        heading: '1. Copyright & Brand Notice',
        body: [
          `© ${LEGAL_META.copyrightYear} ${LEGAL_META.brand}. All rights reserved.`,
          `${LEGAL_META.appName} is developed and maintained by ${LEGAL_META.brand} in ${LEGAL_META.country}.`,
        ],
      },
      {
        heading: '2. Open-Source Software Acknowledgments',
        body: [
          'This application incorporates open-source software components provided under their respective licenses (MIT, ISC, BSD, 0BSD and Apache-2.0). Their copyright notices and full license texts are included with the App in the file third-party-notices.txt (open it at <app address>/third-party-notices.txt, or in the public/ folder of the source repository):',
        ],
        bullets: [
          'React & React DOM (MIT License) — user interface rendering',
          'Vite & vite-plugin-pwa (MIT License) — build tooling and offline service worker support',
          'Tailwind CSS (MIT License) — responsive interface styling',
          'Lucide Icons (ISC License) — interface icons',
          'Recharts (MIT License) — revenue and profit trend charts',
          'Capacitor Android Runtime (MIT License) — native Android APK packaging',
          'AndroidX libraries by Google (Apache License 2.0) — Android app compatibility and splash screen',
          'Workbox by Google (MIT License) — offline caching inside the service worker',
        ],
      },
      {
        heading: '3. Version History',
        body: ['Recent milestones:'],
        bullets: [
          `v${APP_VERSION} — Complete JustSoft legal & compliance suite (Policy v${LEGAL_META.legalVersion}), First-Launch Agreement, Backup Reminder banner, Security checklist, direct contact links, and Receipt Footer Note.`,
          'v3.0.0 — FEFO multi-batch tracking, barcode lookup, reorder POs, customer credit ledger, expenses & cash close, trend charts, PIN lock, and PWA offline support.',
          'v2.0.0 — Multi-item cart, receipts, refunds, cost/profit tracking, stock movement logs, CSV exports, and JSON backup/restore.',
        ],
      },
    ],
  },
];

export function buildLegalTextBundle(): string {
  const lines: string[] = [
    `${LEGAL_META.appName.toUpperCase()} — LEGAL POLICIES, COMPLIANCE & USER PROTECTION`,
    `Developer / Brand: ${LEGAL_META.brand}`,
    `Target Country: ${LEGAL_META.country}`,
    `App Version: ${APP_VERSION}`,
    `Policy Version: ${LEGAL_META.legalVersion}`,
    `Effective Date: ${LEGAL_META.effectiveDate}`,
    `Support Email: ${LEGAL_META.supportEmail}`,
    `Support Phone: ${LEGAL_META.supportPhone} (${LEGAL_META.supportPhoneIntl})`,
    `License / Payment Model: ${LEGAL_META.paymentModel}`,
    `Copyright: © ${LEGAL_META.copyrightYear} ${LEGAL_META.brand}. All rights reserved.`,
    '',
  ];

  for (const doc of LEGAL_DOCS) {
    lines.push('====================================================================');
    lines.push(doc.title.toUpperCase());
    lines.push('====================================================================');
    lines.push('');
    for (const section of doc.sections) {
      lines.push(section.heading);
      for (const p of section.body) {
        lines.push(`  ${p}`);
      }
      if (section.bullets) {
        for (const b of section.bullets) {
          lines.push(`  - ${b}`);
        }
      }
      lines.push('');
    }
  }

  return lines.join('\n');
}

function LegalDocContent({ doc }: { doc: PolicyDoc }) {
  return (
    <div className="flex flex-col gap-3.5 text-[13.5px] leading-relaxed text-ink">
      <div className="flex items-center gap-2 pb-1.5 border-b border-line">
        <doc.Icon className="w-4 h-4 text-primary shrink-0" />
        <h3 className="text-[15.5px] font-bold text-ink">{doc.title}</h3>
      </div>
      {doc.sections.map((section) => (
        <div key={section.heading} className="flex flex-col gap-1.5">
          <h4 className="text-[13.5px] font-bold text-ink">{section.heading}</h4>
          {section.body.map((paragraph, idx) => (
            <p key={idx} className="text-muted">
              {paragraph}
            </p>
          ))}
          {section.bullets ? (
            <ul className="list-disc pl-5 flex flex-col gap-1 text-muted">
              {section.bullets.map((bullet, idx) => (
                <li key={idx}>{bullet}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function ContactQuickBar() {
  return (
    <div className="flex flex-wrap gap-2">
      <a
        href={`mailto:${LEGAL_META.supportEmail}`}
        className="h-9 px-3 rounded-[9px] border border-line bg-surface hover:bg-bg text-[12.5px] font-bold text-primary inline-flex items-center gap-1.5 transition-colors"
      >
        <Mail className="w-3.5 h-3.5" />
        {LEGAL_META.supportEmail}
      </a>
      <a
        href={`tel:${LEGAL_META.supportPhone}`}
        className="h-9 px-3 rounded-[9px] border border-line bg-surface hover:bg-bg text-[12.5px] font-bold text-primary inline-flex items-center gap-1.5 transition-colors"
      >
        <Phone className="w-3.5 h-3.5" />
        {LEGAL_META.supportPhone}
      </a>
    </div>
  );
}

export function FirstLaunchAgreementScreen({
  onAccept,
}: {
  onAccept: () => void;
}) {
  const [activeTab, setActiveTab] = useState<LegalTab>('terms');
  const [checked, setChecked] = useState(false);

  const activeDoc = LEGAL_DOCS.find((d) => d.id === activeTab) ?? LEGAL_DOCS[0];

  const handleSaveCopy = () => {
    triggerDownload(
      'My-Pharmacy-Legal-Policies.txt',
      buildLegalTextBundle(),
      'text/plain;charset=utf-8'
    );
  };

  return (
    <div className="fixed inset-0 z-[100] bg-bg flex items-center justify-center p-3 sm:p-5">
      <Card className="w-full max-w-[700px] max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="bg-primary px-5 py-4 text-white shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Scale className="w-5 h-5 shrink-0" />
              <div className="min-w-0">
                <h1 className="text-[18px] font-bold leading-tight truncate">
                  {LEGAL_META.appName}
                </h1>
                <p className="text-[12.5px] text-white/80 leading-snug mt-0.5">
                  {LEGAL_META.brand} ({LEGAL_META.country}) · v{APP_VERSION} · Policy v
                  {LEGAL_META.legalVersion}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSaveCopy}
              className="h-8 px-2.5 rounded-[8px] bg-white/15 hover:bg-white/25 text-white text-[12px] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
              aria-label="Download legal policies copy"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Save copy</span>
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-bold text-white/95">
            <span className="rounded-full bg-white/15 px-2.5 py-0.5">100% Offline</span>
            <span className="rounded-full bg-white/15 px-2.5 py-0.5">Zero Tracking</span>
            <span className="rounded-full bg-white/15 px-2.5 py-0.5">Ghana Act 843</span>
            <span className="rounded-full bg-white/15 px-2.5 py-0.5">
              Pharmacy Council / FDA / GRA
            </span>
          </div>
        </div>

        {/* Policy tabs */}
        <div className="px-4 pt-3 pb-2 border-b border-line bg-surface shrink-0 flex gap-1.5 overflow-x-auto">
          {LEGAL_DOCS.slice(0, 4).map((doc) => {
            const active = activeTab === doc.id;
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => setActiveTab(doc.id)}
                className={`h-8 px-3 rounded-[8px] text-[12.5px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-primary text-white'
                    : 'bg-bg text-muted hover:text-ink border border-line'
                }`}
              >
                <doc.Icon className="w-3.5 h-3.5" />
                {doc.shortLabel}
              </button>
            );
          })}
        </div>

        {/* Scrollable legal document body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 bg-surface">
          <LegalDocContent doc={activeDoc} />
        </div>

        {/* Footer agreement controls */}
        <div className="border-t border-line bg-bg px-5 py-4 flex flex-col gap-3 shrink-0">
          <button
            type="button"
            role="checkbox"
            aria-checked={checked}
            onClick={() => setChecked((prev) => !prev)}
            className="flex items-start gap-2.5 text-left cursor-pointer group"
          >
            {checked ? (
              <CheckSquare className="w-5 h-5 text-primary shrink-0 mt-0.5" />
            ) : (
              <Square className="w-5 h-5 text-muted group-hover:text-ink shrink-0 mt-0.5" />
            )}
            <span className="text-[13.5px] font-bold text-ink leading-snug">
              {LEGAL_CHECKBOX_LABEL}
            </span>
          </button>

          <PrimaryButton onClick={onAccept} disabled={!checked} className="w-full">
            Accept &amp; Continue
          </PrimaryButton>
        </div>
      </Card>
    </div>
  );
}

export function AboutLegalSheet({
  initialTab = 'privacy',
  accepted,
  hasPin,
  onClose,
  onReviewAgreement,
}: {
  initialTab?: LegalTab;
  accepted: LegalAcceptanceRecord | null;
  hasPin: boolean;
  onClose: () => void;
  onReviewAgreement?: () => void;
}) {
  const [activeTab, setActiveTab] = useState<LegalTab>(initialTab);
  const activeDoc = LEGAL_DOCS.find((d) => d.id === activeTab) ?? LEGAL_DOCS[0];

  const handleDownloadLegal = () => {
    triggerDownload(
      'My-Pharmacy-Legal-Policies.txt',
      buildLegalTextBundle(),
      'text/plain;charset=utf-8'
    );
  };

  return (
    <Sheet
      wide
      title="About & Legal Center"
      subtitle={`${LEGAL_META.appName} · v${APP_VERSION} · Policy v${LEGAL_META.legalVersion}`}
      onClose={onClose}
      actions={
        <>
          <SecondaryButton onClick={handleDownloadLegal} className="flex-1">
            <Download className="w-4 h-4" />
            Export (.txt)
          </SecondaryButton>
          <PrimaryButton onClick={onClose} className="flex-1">
            Close
          </PrimaryButton>
        </>
      }
    >
      <div className="rounded-[12px] bg-bg border border-line p-3.5 flex flex-col gap-2.5 text-[12.5px]">
        <div className="flex flex-wrap items-center justify-between gap-2 text-muted">
          <div>
            <strong className="text-ink">Developer:</strong> {LEGAL_META.brand} ({LEGAL_META.country})
            &nbsp;·&nbsp; <strong className="text-ink">Effective:</strong> {LEGAL_META.effectiveDate}
          </div>
          {accepted ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-ok-soft text-ok px-2.5 h-5 text-[11px] font-bold">
              <CheckCircle2 className="w-3 h-3" />
              Accepted {new Date(accepted.acceptedAt).toLocaleDateString()}
            </span>
          ) : null}
        </div>
        <ContactQuickBar />
        {activeTab === 'security' ? (
          <div className="rounded-[9px] border border-line bg-surface px-3 py-2 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-ink font-bold text-[12.5px]">
              <Lock className={`w-3.5 h-3.5 ${hasPin ? 'text-ok' : 'text-warn'}`} />
              Local PIN lock: {hasPin ? 'Enabled' : 'Not set (recommended)'}
            </span>
            <span className="text-[11.5px] text-muted">Configure in Settings</span>
          </div>
        ) : null}
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-0.5">
        {LEGAL_DOCS.map((doc) => {
          const active = activeTab === doc.id;
          return (
            <button
              key={doc.id}
              type="button"
              onClick={() => setActiveTab(doc.id)}
              className={`h-8 px-3 rounded-[8px] text-[12.5px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                active
                  ? 'bg-primary text-white'
                  : 'bg-surface text-muted hover:text-ink border border-line'
              }`}
            >
              <doc.Icon className="w-3.5 h-3.5" />
              {doc.shortLabel}
            </button>
          );
        })}
      </div>

      <div className="border border-line rounded-[12px] p-4 bg-surface">
        <LegalDocContent doc={activeDoc} />
      </div>

      {onReviewAgreement ? (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onReviewAgreement}
            className="text-[12.5px] font-bold text-muted hover:text-primary cursor-pointer hover:underline"
          >
            View First-Launch Agreement Screen again
          </button>
        </div>
      ) : null}
    </Sheet>
  );
}
