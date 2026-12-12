import type { LicenseCache, LicenseStatus } from '../types/models';

const KEY = 'alshifaa_license_cache';
const DEVICE = 'alshifaa_device_fingerprint';
const PRODUCT_CODE = 'ALSHIFAA_ERP';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_rmhLZWTTsyjGobIGLc2I1Q_FBNSqVMQ';

export async function getDeviceId() {
  let id = localStorage.getItem(DEVICE) || '';
  const extra = [navigator.userAgent, screen.width, screen.height, navigator.language].join('|');
  if (!id) {
    const raw = crypto.randomUUID() + extra;
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
    id = Array.from(new Uint8Array(hash)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(DEVICE, id);
  }
  return id;
}

export function getCachedLicense(): LicenseCache | null {
  const raw = localStorage.getItem(KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<LicenseCache>;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as LicenseCache;
  } catch {
    localStorage.removeItem(KEY);
    return null;
  }
}

export function licenseGate() {
  const license = getCachedLicense();
  if (!license) return { ok: false, readOnly: true, message: 'يرجى تفعيل الترخيص عبر الإنترنت أولاً' };
  const lastValidation = Date.parse(license.last_validation);
  const graceDays = Number(license.grace_days);
  const currentDevice = localStorage.getItem(DEVICE);
  const validType = license.license_type === 'ANNUAL' || license.license_type === 'LIFETIME';
  if (!validType || !license.signature || !license.license_key || !license.status || !Number.isFinite(lastValidation) || !Number.isFinite(graceDays) || graceDays < 0 || graceDays > 30 || !currentDevice || license.device_id !== currentDevice) {
    return { ok: false, readOnly: true, message: 'بيانات الترخيص أو ربط الجهاز غير صالحة؛ أعد التحقق عبر الإنترنت.' };
  }
  if (license.status !== 'ACTIVE') return { ok: false, readOnly: true, message: 'الترخيص غير نشط أو موقوف.' };
  const expiry = license.license_type === 'LIFETIME' ? Number.POSITIVE_INFINITY : Date.parse(String(license.expires_at || ''));
  if (license.license_type === 'ANNUAL' && (!Number.isFinite(expiry) || expiry < Date.now())) return { ok: false, readOnly: true, message: 'انتهت صلاحية الترخيص.' };
  if (Date.now() - lastValidation > graceDays * 86_400_000) return { ok: false, readOnly: true, message: 'انتهت مهلة العمل دون اتصال، يلزم التحقق عبر الإنترنت.' };
  return { ok: true, readOnly: false, message: navigator.onLine ? '● متصل' : '● غير متصل - يمكنك متابعة العمل' };
}

export async function validateLicense(endpoint: string, licenseKey: string) {
  const normalizedEndpoint = String(endpoint || '').trim().replace(/\/+$/, '');
  const normalizedKey = String(licenseKey || '').trim();
  if (!/^https?:\/\//i.test(normalizedEndpoint)) throw new Error('رابط خادم التراخيص غير صالح');
  if (!normalizedKey) throw new Error('أدخل مفتاح الترخيص');
  const deviceId = await getDeviceId();
  let response: Response;
  try {
    response = await fetch(`${normalizedEndpoint}/functions/v1/license-check`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: SUPABASE_PUBLISHABLE_KEY },
      body: JSON.stringify({ license_key: normalizedKey, device_id: deviceId, product_code: PRODUCT_CODE, device_name: navigator.userAgent.slice(0, 120), platform: navigator.platform || "web" }),
    });
  } catch { throw new Error('تعذر الاتصال بخادم التراخيص'); }
  let data: any;
  try { data = await response.json(); } catch { throw new Error('استجابة خادم التراخيص غير صالحة'); }
  if (!response.ok) throw new Error(data?.error || 'تعذر التحقق من الترخيص');
  if (!data.signature || !data.status || (data.expires_at === undefined && data.license_type !== 'LIFETIME')) throw new Error('استجابة ترخيص غير صالحة');
  if (String(data.status).toUpperCase() !== 'ACTIVE') throw new Error('الترخيص غير نشط أو موقوف.');
  if (data.device_id && data.device_id !== deviceId) throw new Error('الترخيص مرتبط بجهاز آخر.');
  const licenseType = String(data.license_type || (data.expires_at === null ? 'LIFETIME' : 'ANNUAL')).toUpperCase();
  const graceDays = Math.min(30, Math.max(0, Number(data.grace_days ?? 7)));
  if (!['ANNUAL', 'LIFETIME'].includes(licenseType) || !Number.isFinite(graceDays) || (licenseType === 'ANNUAL' && (!data.expires_at || !Number.isFinite(Date.parse(data.expires_at)) || Date.parse(data.expires_at) < Date.now()))) throw new Error('بيانات انتهاء الترخيص غير صالحة');
  const timestamp = new Date().toISOString();
  const cache: LicenseCache = { ...data, license_key: normalizedKey, device_id: deviceId, license_type: licenseType, last_validation: timestamp, last_seen: timestamp, grace_days: graceDays, status: String(data.status).toUpperCase() as LicenseStatus };
  localStorage.setItem(KEY, JSON.stringify(cache));
  return cache;
}

export function clearLicense() { localStorage.removeItem(KEY); }
