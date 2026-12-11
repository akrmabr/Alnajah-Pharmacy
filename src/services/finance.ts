import { db, getPharmacyId } from './db';
import { now, uid, localDate } from '../utils/ids';
import { audit } from './audit';
import { assertUserArea } from './guards';

export async function addExpense(userId: string, amount: number, category: string, description?: string) {
  await assertUserArea(userId, 'expenses');
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('أدخل مبلغاً صحيحاً أكبر من صفر.');
  if (!category.trim()) throw new Error('حدد بند المصروف.');
  const timestamp = now();
  const expense = { id: uid('exp'), pharmacy_id: getPharmacyId(), created_at: timestamp, updated_at: timestamp, amount, date: localDate(new Date(timestamp)), category: category.trim(), description: description?.trim() || '' };
  await db.transaction('rw', db.expenses, db.audit_logs, async () => {
    await db.expenses.add(expense);
    await audit(userId, 'expense_recorded', 'expenses', expense.id, expense);
  });
  return expense;
}
