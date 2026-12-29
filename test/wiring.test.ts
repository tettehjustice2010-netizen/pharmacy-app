import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Guards against UI rewrites silently disconnecting the staff, approval and backup features.
 * The store logic can pass every unit test while the screens that use it are no longer rendered,
 * so check that the app shell still imports and renders them.
 */
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

describe('feature wiring', () => {
  const app = read('src/App.tsx');
  const sheets = read('src/components/Sheets.tsx');

  it('App renders the staff sign-in, approval, accounts, activity log and backups screens', () => {
    for (const name of ['LoginScreen', 'ApprovalSheet', 'StaffAccountsCard', 'AuditLogCard', 'BackupsCard']) {
      expect(app, `${name} is not rendered in App.tsx`).toContain(`<${name}`);
    }
  });

  it('App starts daily automatic backups and auto-lock', () => {
    expect(app).toContain('ensureDailySnapshot(');
    expect(app).toContain('store.logout(');
    expect(app).toContain("store.intSetting('auto_lock_minutes')");
  });

  it('checkout asks for discount approval and records cash received', () => {
    expect(sheets).toContain('requestApproval');
    expect(sheets).toContain('cashTenderedRaw');
  });

  it('receipts can be shared on WhatsApp', () => {
    expect(sheets).toContain('whatsAppLink(');
  });
});
