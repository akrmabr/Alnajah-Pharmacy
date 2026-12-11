import { db, getPharmacyId } from './db';
import { now, uid } from '../utils/ids';
import { audit } from './audit';
import { assertUserArea } from './guards';

export async function saveParty(userId: string, type: 'customers' | 'suppliers', input: any) {
  await assertUserArea(userId, type);
  const pharmacyId = getPharmacyId();
  const name = String(input.name || '').trim();
  if (!name) throw new Error('اسم العميل أو المورد مطلوب.');
  const creditLimit = Number(input.credit_limit || 0);
  if (!Number.isFinite(creditLimit) || creditLimit < 0) throw new Error('حد الائتمان غير صالح.');
  const fields = { name, phone: String(input.phone || '').trim(), address: String(input.address || '').trim(), email: String(input.email || '').trim(), company: type === 'suppliers' ? String(input.company || '').trim() : undefined, notes: String(input.notes || '').trim(), credit_limit: creditLimit };
  const table = type === 'customers' ? db.customers : db.suppliers;
  let id = String(input.id || '');
  await db.transaction('rw', table, db.audit_logs, async () => {
    if (id) {
      const existing = await table.get(id);
      if (!existing || existing.pharmacy_id !== pharmacyId) throw new Error('السجل غير موجود في هذه الصيدلية.');
      await table.update(id, { ...fields, balance: existing.balance, updated_at: now() });
      await audit(userId, `${type}_updated`, type, id, fields);
    } else {
      id = uid(type === 'customers' ? 'customer' : 'supplier');
      await table.add({ id, pharmacy_id: pharmacyId, created_at: now(), updated_at: now(), balance: 0, ...fields });
      await audit(userId, `${type}_created`, type, id, fields);
    }
  });
  return id;
}
