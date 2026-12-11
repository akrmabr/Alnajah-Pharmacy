import { db, getPharmacyId } from './db';
import type { Role, User } from '../types/models';
import { now, uid } from '../utils/ids';
import { audit } from './audit';

const SESSION_KEY = 'alshifaa_session';
const ATTEMPT_PREFIX = 'alshifaa_login_attempts:';
const PBKDF2_ITERATIONS = 210_000;
const encoder = new TextEncoder();

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string) {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2) return new Uint8Array();
  return new Uint8Array(hex.match(/.{2}/g)!.map((part) => parseInt(part, 16)));
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt.slice().buffer as ArrayBuffer, iterations }, material, 256);
  return new Uint8Array(bits);
}

export async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toHex(salt)}$${toHex(hash)}`;
}

async function verifyLegacy(password: string, stored: string) {
  const [salt, expected] = String(stored || '').split(':');
  if (!salt || !expected) return false;
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(`${salt}:${password}`));
  return toHex(new Uint8Array(digest)) === expected;
}

export async function verify(password: string, stored: string) {
  const parts = String(stored || '').split('$');
  if (parts[0] !== 'pbkdf2' || parts.length !== 4) return verifyLegacy(password, stored);
  const iterations = Number(parts[1]);
  const salt = fromHex(parts[2]);
  const expected = fromHex(parts[3]);
  if (!Number.isInteger(iterations) || iterations < 100_000 || iterations > 1_000_000 || salt.length !== 16 || expected.length !== 32) return false;
  const actual = await pbkdf2(password, salt, iterations);
  let difference = 0;
  for (let i = 0; i < actual.length; i++) difference |= actual[i] ^ expected[i];
  return difference === 0;
}

function readAttempts(username: string): { count: number; firstAt: number; lockedUntil: number } {
  try {
    return JSON.parse(localStorage.getItem(ATTEMPT_PREFIX + username.toLowerCase()) || 'null') || { count: 0, firstAt: 0, lockedUntil: 0 };
  } catch {
    return { count: 0, firstAt: 0, lockedUntil: 0 };
  }
}

function writeAttempts(username: string, value: { count: number; firstAt: number; lockedUntil: number }) {
  localStorage.setItem(ATTEMPT_PREFIX + username.toLowerCase(), JSON.stringify(value));
}

export async function login(username: string, password: string) {
  const key = String(username || '').trim().toLowerCase();
  if (!key || !password) throw new Error('أدخل اسم المستخدم وكلمة المرور.');
  const attempts = readAttempts(key);
  if (attempts.lockedUntil > Date.now()) {
    const minutes = Math.ceil((attempts.lockedUntil - Date.now()) / 60_000);
    throw new Error(`تم إيقاف محاولات الدخول مؤقتاً. حاول بعد ${minutes} دقيقة.`);
  }
  const user = await db.users.where('pharmacy_id').equals(getPharmacyId()).filter((row) => row.username.toLowerCase() === key || row.email.toLowerCase() === key).first();
  const valid = !!user && user.pharmacy_id === getPharmacyId() && user.active && await verify(password, user.password_hash);
  if (!valid) {
    const fresh = attempts.firstAt && Date.now() - attempts.firstAt < 15 * 60_000 ? attempts : { count: 0, firstAt: Date.now(), lockedUntil: 0 };
    fresh.count += 1;
    if (fresh.count >= 5) fresh.lockedUntil = Date.now() + 15 * 60_000;
    writeAttempts(key, fresh);
    throw new Error('بيانات الدخول غير صحيحة.');
  }
  localStorage.removeItem(ATTEMPT_PREFIX + key);
  // Upgrade legacy SHA-256 hashes after a successful login.
  if (!String(user.password_hash).startsWith('pbkdf2$')) {
    await db.users.update(user.id, { password_hash: await hashPassword(password), updated_at: now() });
  }
  localStorage.setItem(SESSION_KEY, JSON.stringify({ userId: user.id, ts: Date.now() }));
  await db.users.update(user.id, { last_login: now(), updated_at: now() });
  await audit(user.id, 'login', 'users', user.id);
  return user;
}

export async function currentUser() {
  const raw = localStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    const session = JSON.parse(raw);
    if (!session?.userId || !Number.isFinite(Number(session.ts))) { logout(); return null; }
    const settings = await db.settings.get('settings');
    const timeout = Math.max(5, Number(settings?.session_timeout_minutes || 30)) * 60_000;
    if (Date.now() - Number(session.ts) > timeout) { logout(); return null; }
    const user = await db.users.get(session.userId);
    if (!user?.active || user.pharmacy_id !== getPharmacyId()) { logout(); return null; }
    return user;
  } catch {
    logout();
    return null;
  }
}

export async function touchSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return false;
    const session = JSON.parse(raw);
    if (!session?.userId || !Number.isFinite(Number(session.ts))) { logout(); return false; }
    const settings = await db.settings.get('settings');
    const timeout = Math.max(5, Number(settings?.session_timeout_minutes || 30)) * 60_000;
    if (Date.now() - Number(session.ts) > timeout) { logout(); return false; }
    localStorage.setItem(SESSION_KEY, JSON.stringify({ ...session, ts: Date.now() }));
    return true;
  } catch { logout(); return false; }
}

export function logout() { localStorage.removeItem(SESSION_KEY); }

export const permissions: Record<Role, string[]> = {
  OWNER: ['*'],
  ADMIN: ['*'],
  PHARMACIST: ['dashboard', 'pos', 'sales', 'products', 'inventory', 'customers', 'reports'],
  CASHIER: ['pos', 'sales', 'customers'],
  INVENTORY: ['products', 'inventory', 'purchases', 'suppliers', 'reports'],
  ACCOUNTANT: ['expenses', 'payments', 'reports', 'customers', 'suppliers'],
  VIEWER: ['dashboard', 'reports'],
};

export function can(role: Role | undefined, area: string) {
  return !!role && !!permissions[role] && (permissions[role].includes('*') || permissions[role].includes(area));
}

export async function usersCount() { return db.users.where('pharmacy_id').equals(getPharmacyId()).count(); }

export async function createInitialOwner(input: { pharmacyName: string; ownerName: string; email: string; phone?: string; password: string }) {
  if (!input.pharmacyName.trim() || !input.ownerName.trim() || !input.email.trim()) throw new Error('أكمل بيانات الصيدلية والمالك.');
  if (input.password.length < 12) throw new Error('كلمة المرور يجب ألا تقل عن 12 حرفاً.');
  const pharmacy_id = getPharmacyId();
  const existing = await db.users.where('pharmacy_id').equals(pharmacy_id).count();
  if (existing > 0) throw new Error('تم إعداد حساب المالك مسبقاً');
  const u: User = { id: uid('user'), pharmacy_id, created_at: now(), updated_at: now(), name: input.ownerName.trim(), email: input.email.trim(), username: input.email.trim(), password_hash: await hashPassword(input.password), role: 'OWNER', active: true };
  await db.transaction('rw', db.users, db.settings, db.audit_logs, async () => {
    await db.users.add(u);
    await db.settings.update('settings', { pharmacy_name: input.pharmacyName.trim(), email: input.email.trim(), phone: input.phone || '', updated_at: now() });
    await audit(u.id, 'إنشاء حساب المالك', 'users', u.id, { pharmacyName: input.pharmacyName, email: input.email });
  });
  localStorage.setItem(SESSION_KEY, JSON.stringify({ userId: u.id, ts: Date.now() }));
  return u;
}

const assignableRoles: Role[] = ['ADMIN', 'PHARMACIST', 'CASHIER', 'INVENTORY', 'ACCOUNTANT', 'VIEWER'];

async function requireAdminActor(actorId: string) {
  const actor = await db.users.get(actorId);
  if (!actor || !actor.active || actor.pharmacy_id !== getPharmacyId() || !['OWNER', 'ADMIN'].includes(actor.role)) throw new Error('هذه العملية متاحة لمدير النظام فقط.');
  return actor;
}

export async function createUser(actorId: string, input: { name: string; email: string; username: string; password: string; role: Role }) {
  const actor = await requireAdminActor(actorId);
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const username = input.username.trim().toLowerCase();
  if (!name || !email || !username) throw new Error('أكمل الاسم والبريد واسم المستخدم.');
  if (input.password.length < 12) throw new Error('كلمة المرور يجب ألا تقل عن 12 حرفاً.');
  if (!assignableRoles.includes(input.role) || (actor.role === 'ADMIN' && input.role === 'ADMIN')) throw new Error('الدور الوظيفي المحدد غير مسموح.');
  const pharmacyId = getPharmacyId();
  const existing = await db.users.where('pharmacy_id').equals(pharmacyId).toArray();
  if (existing.some((user) => user.email.toLowerCase() === email || user.username.toLowerCase() === username)) throw new Error('البريد الإلكتروني أو اسم المستخدم مستخدم مسبقاً.');
  const timestamp = now();
  const user: User = { id: uid('user'), pharmacy_id: pharmacyId, created_at: timestamp, updated_at: timestamp, name, email, username, password_hash: await hashPassword(input.password), role: input.role, active: true };
  await db.transaction('rw', db.users, db.audit_logs, async () => {
    await db.users.add(user);
    await audit(actorId, 'user_created', 'users', user.id, { name, email, username, role: input.role });
  });
  return user;
}

export async function setUserActive(actorId: string, targetId: string, active: boolean) {
  const actor = await requireAdminActor(actorId);
  if (actorId === targetId) throw new Error('لا يمكنك إيقاف حسابك الحالي.');
  await db.transaction('rw', db.users, db.audit_logs, async () => {
    const target = await db.users.get(targetId);
    if (!target || target.pharmacy_id !== getPharmacyId()) throw new Error('المستخدم غير موجود.');
    if (actor.role !== 'OWNER' && ['OWNER', 'ADMIN'].includes(target.role)) throw new Error('لا يملك المدير صلاحية تعديل حساب المالك أو مدير آخر.');
    if (!active && target.role === 'OWNER') {
      const activeOwners = await db.users.where('pharmacy_id').equals(getPharmacyId()).filter((user) => user.role === 'OWNER' && user.active).count();
      if (activeOwners <= 1) throw new Error('لا يمكن إيقاف آخر حساب مالك نشط.');
    }
    await db.users.update(targetId, { active, updated_at: now() });
    await audit(actorId, active ? 'user_activated' : 'user_deactivated', 'users', targetId, { active });
  });
}

export async function resetUserPassword(actorId: string, targetId: string, password: string) {
  if (password.length < 12) throw new Error('كلمة المرور يجب ألا تقل عن 12 حرفاً.');
  const actor = await requireAdminActor(actorId);
  const target = await db.users.get(targetId);
  if (!target || target.pharmacy_id !== getPharmacyId()) throw new Error('المستخدم غير موجود.');
  if (actor.role !== 'OWNER' && ['OWNER', 'ADMIN'].includes(target.role)) throw new Error('لا يملك المدير صلاحية تغيير كلمة مرور المالك أو مدير آخر.');
  const passwordHash = await hashPassword(password);
  await db.transaction('rw', db.users, db.audit_logs, async () => {
    await db.users.update(targetId, { password_hash: passwordHash, updated_at: now() });
    await audit(actorId, 'user_password_reset', 'users', targetId);
  });
}
