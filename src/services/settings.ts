import { db, getPharmacyId } from './db';
import { now } from '../utils/ids';
import { audit } from './audit';
import { assertUserArea } from './guards';
import type { Settings } from '../types/models';

export async function saveSettings(userId: string, input: Partial<Settings>) {
  await assertUserArea(userId, 'settings');
  const pharmacyId = getPharmacyId();
  const current = await db.settings.get('settings');
  if (!current || current.pharmacy_id !== pharmacyId) throw new Error('إعدادات الصيدلية غير موجودة أو غير متطابقة.');
  const taxRate = Number(input.tax_rate ?? current.tax_rate ?? 0);
  const graceDays = Number(input.offline_grace_days ?? current.offline_grace_days ?? 7);
  const sessionTimeout = Number(input.session_timeout_minutes ?? current.session_timeout_minutes ?? 30);
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) throw new Error('نسبة الضريبة يجب أن تكون بين 0 و100.');
  if (!Number.isInteger(graceDays) || graceDays < 0 || graceDays > 30) throw new Error('مدة السماح دون إنترنت يجب أن تكون بين 0 و30 يوماً.');
  if (!Number.isInteger(sessionTimeout) || sessionTimeout < 5 || sessionTimeout > 480) throw new Error('مدة الجلسة يجب أن تكون بين 5 دقائق و8 ساعات.');
  const allowed: Partial<Settings> = {
    pharmacy_name: String(input.pharmacy_name ?? current.pharmacy_name).trim(),
    address: String(input.address ?? current.address ?? ''),
    phone: String(input.phone ?? current.phone ?? ''),
    email: String(input.email ?? current.email ?? ''),
    tax_number: String(input.tax_number ?? current.tax_number ?? ''),
    currency: String(input.currency ?? current.currency),
    currency_symbol: String(input.currency_symbol ?? current.currency_symbol).trim(),
    invoice_footer: String(input.invoice_footer ?? current.invoice_footer ?? ''),
    default_paper: String(input.default_paper ?? current.default_paper ?? '80mm'),
    tax_rate: taxRate,
    offline_grace_days: graceDays,
    session_timeout_minutes: sessionTimeout,
    logo: input.logo === undefined ? current.logo : input.logo,
  };
  if (!allowed.pharmacy_name) throw new Error('اسم الصيدلية مطلوب.');
  if (!['58mm', '80mm', 'A4'].includes(String(allowed.default_paper))) throw new Error('حجم الطباعة غير معتمد.');
  if (allowed.logo && (String(allowed.logo).length > 3_000_000 || !/^data:image\/(png|jpeg|webp);base64,/i.test(String(allowed.logo)))) throw new Error('ملف الشعار غير صالح أو حجمه أكبر من المسموح.');
  await db.transaction('rw', db.settings, db.audit_logs, async () => {
    await db.settings.update('settings', { ...allowed, updated_at: now() });
    await audit(userId, 'settings_updated', 'settings', 'settings', { ...allowed, logo: allowed.logo ? '[image]' : '' });
  });
}
