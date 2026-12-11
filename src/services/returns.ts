import { db, getPharmacyId } from './db';
import type { Return as ReturnRow } from '../types/models';
import { now, uid } from '../utils/ids';
import { audit } from './audit';
import { assertOwnerOrAdmin } from './guards';

/** Full stock return for an unpaid/credit sale only. Cash refund processing is not yet implemented. */
export async function returnSale(userId: string, saleId: string, reason: string) {
  await assertOwnerOrAdmin(userId);
  const pharmacyId = getPharmacyId();
  if (!reason.trim()) throw new Error('اكتب سبب المرتجع.');
  await db.transaction('rw', [db.sales, db.sale_items, db.batches, db.returns, db.stock_movements, db.customers, db.audit_logs], async () => {
    const sale = await db.sales.get(saleId);
    if (!sale || sale.pharmacy_id !== pharmacyId || sale.status !== 'COMPLETED') throw new Error('الفاتورة غير قابلة للترجيع');
    if (Number(sale.paid || 0) > 0) throw new Error('لا يمكن تنفيذ مرتجع مالي لهذه الفاتورة؛ نظام رد المبالغ النقدية غير مكتمل حالياً.');
    if (sale.customer_id && await db.payments.where('party_id').equals(sale.customer_id).filter((payment) => payment.party_type === 'customer' && payment.created_at >= sale.created_at).count()) throw new Error('يوجد تحصيل لاحق من العميل ولا يمكن تحديد تخصيصه لهذه الفاتورة تلقائياً؛ راجع الحساب يدوياً.');
    const items = await db.sale_items.where('sale_id').equals(saleId).toArray();
    if (!items.length) throw new Error('لا توجد أصناف في الفاتورة');
    const alreadyReturned = await db.returns.where('source_id').equals(saleId).count();
    if (alreadyReturned > 0) throw new Error('تم ترجيع هذه الفاتورة مسبقاً');

    let customer;
    if (Number(sale.remaining || 0) > 0) {
      if (!sale.customer_id) throw new Error('الفاتورة الآجلة لا ترتبط بعميل؛ راجع البيانات قبل المرتجع.');
      customer = await db.customers.get(sale.customer_id);
      if (!customer || customer.pharmacy_id !== pharmacyId || Number(customer.balance || 0) < Number(sale.remaining || 0)) throw new Error('رصيد العميل لا يطابق المبلغ المستحق للفاتورة؛ راجع الحساب قبل المرتجع.');
    }

    const timestamp = now();
    const returnRows: ReturnRow[] = [];
    for (const item of items) {
      const batch = await db.batches.get(item.batch_id);
      if (!batch || batch.pharmacy_id !== pharmacyId) throw new Error('لم يتم العثور على تشغيلة أحد الأصناف');
      const before = batch.quantity;
      const after = before + item.quantity;
      await db.batches.update(batch.id, { quantity: after, updated_at: timestamp });
      returnRows.push({ id: uid('return'), pharmacy_id: pharmacyId, created_at: timestamp, updated_at: timestamp, type: 'SALE_RETURN', source_id: saleId, product_id: item.product_id, batch_id: item.batch_id, quantity: item.quantity, amount: item.line_total, reason: reason.trim(), user_id: userId });
      await db.stock_movements.add({ id: uid('move'), pharmacy_id: pharmacyId, created_at: timestamp, updated_at: timestamp, product_id: item.product_id, batch_id: item.batch_id, type: 'return', quantity: item.quantity, before_qty: before, after_qty: after, reference_id: saleId, user_id: userId, notes: reason.trim() });
    }
    await db.returns.bulkAdd(returnRows);
    await db.sales.update(saleId, { status: 'RETURNED', updated_at: timestamp });
    if (customer && sale.remaining > 0) await db.customers.update(customer.id, { balance: Number(customer.balance || 0) - Number(sale.remaining || 0), updated_at: timestamp });
    await audit(userId, 'sale_return', 'returns', saleId, { reason: reason.trim(), sale_id: saleId, item_count: items.length });
  });
}
