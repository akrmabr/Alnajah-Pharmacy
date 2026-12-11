import { db, getPharmacyId } from './db';
import { can } from './auth';

export async function assertUserArea(userId: string, area: string) {
  const user = await db.users.get(userId);
  if (!user || !user.active || user.pharmacy_id !== getPharmacyId()) throw new Error('انتهت صلاحية جلسة المستخدم. سجّل الدخول مجدداً.');
  if (!can(user.role, area)) throw new Error('ليس لديك صلاحية لتنفيذ هذه العملية.');
  return user;
}

export async function assertOwnerOrAdmin(userId: string) {
  const user = await assertUserArea(userId, 'administration');
  if (user.role !== 'OWNER' && user.role !== 'ADMIN') throw new Error('هذه العملية متاحة لمدير النظام فقط.');
  return user;
}
