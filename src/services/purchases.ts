import { db, getPharmacyId } from './db';
import { now, uid, localDate } from '../utils/ids';
import type { PaymentMethod, Purchase } from '../types/models';
import { audit } from './audit';
import { assertOwnerOrAdmin, assertUserArea } from './guards';

export interface PurchaseLine {
  product_id: string;
  batch_number: string;
  quantity: number;
  purchase_price: number;
  selling_price: number;
  expiry_date?: string;
  manufacture_date?: string;
  discount: number;
  tax: number;
  supplier_id?: string;
}

export async function postPurchase(userId: string, supplierId: string | undefined, invoiceNo: string, paid: number, lines: PurchaseLine[]) {
  await assertUserArea(userId, 'purchases');
  const pharmacyId = getPharmacyId();
  if (!supplierId) throw new Error('اختر المورد قبل ترحيل فاتورة الشراء.');
  if (!lines.length) throw new Error('أضف صنفاً واحداً على الأقل');
  if (!Number.isFinite(paid) || paid < 0) throw new Error('المبلغ المدفوع غير صالح');
  for (const line of lines) {
    const base = line.quantity * line.purchase_price;
    if (!line.product_id || !line.batch_number?.trim() || !Number.isFinite(line.quantity) || line.quantity <= 0 || !Number.isFinite(line.purchase_price) || line.purchase_price < 0 || !Number.isFinite(line.selling_price) || line.selling_price < 0 || !Number.isFinite(line.discount) || line.discount < 0 || line.discount > base || !Number.isFinite(line.tax) || line.tax < 0 || line.tax > 100) throw new Error('بيانات الشراء غير صالحة');
    if (line.expiry_date && (!/^\d{4}-\d{2}-\d{2}$/.test(line.expiry_date) || Number.isNaN(Date.parse(`${line.expiry_date}T00:00:00`)))) throw new Error('تاريخ صلاحية التشغيلة غير صالح.');
    if (line.expiry_date && line.expiry_date < localDate()) throw new Error('لا يمكن ترحيل تشغيلة منتهية الصلاحية.');
  }

  let purchase!: Purchase;
  await db.transaction('rw', [db.purchases, db.purchase_items, db.products, db.batches, db.stock_movements, db.suppliers, db.audit_logs], async () => {
    const supplier = await db.suppliers.get(supplierId);
    if (!supplier || supplier.pharmacy_id !== pharmacyId) throw new Error('المورد غير موجود في هذه الصيدلية.');
    const products = await Promise.all(lines.map((line) => db.products.get(line.product_id)));
    if (products.some((product) => !product || product.pharmacy_id !== pharmacyId)) throw new Error('يوجد دواء غير موجود في هذه الصيدلية.');

    let subtotal = 0;
    let discount = 0;
    let tax = 0;
    const computed = lines.map((line) => {
      const base = line.quantity * line.purchase_price;
      const lineTax = (base - line.discount) * (line.tax / 100);
      const lineTotal = base - line.discount + lineTax;
      subtotal += base;
      discount += line.discount;
      tax += lineTax;
      return { line, lineTax, lineTotal };
    });
    const total = subtotal - discount + tax;
    if (paid > total) throw new Error('المبلغ المدفوع أكبر من إجمالي الشراء.');
    const normalizedInvoice = String(invoiceNo || '').trim() || `P-${Date.now()}`;
    const duplicate = await db.purchases.where('invoice_no').equals(normalizedInvoice).filter((row) => row.pharmacy_id === pharmacyId).count();
    if (duplicate) throw new Error('رقم فاتورة الشراء مستخدم مسبقاً');

    const batchKeys = new Set<string>();
    for (const line of lines) {
      const batchKey = `${line.product_id}::${line.batch_number.trim().toLowerCase()}`;
      if (batchKeys.has(batchKey)) throw new Error('يوجد تكرار لرقم التشغيلة داخل الفاتورة.');
      batchKeys.add(batchKey);
      const duplicateBatch = await db.batches.where('product_id').equals(line.product_id).filter((batch) => batch.pharmacy_id === pharmacyId && batch.batch_number.trim().toLowerCase() === line.batch_number.trim().toLowerCase()).count();
      if (duplicateBatch) throw new Error(`رقم التشغيلة ${line.batch_number} مسجل مسبقاً لهذا الدواء.`);
    }
    const timestamp = now();
    purchase = { id: uid('pur'), pharmacy_id: pharmacyId, created_at: timestamp, updated_at: timestamp, supplier_id: supplierId, invoice_no: normalizedInvoice, date: localDate(new Date(timestamp)), subtotal, discount, tax, total, paid, remaining: total - paid, status: 'POSTED' };
    await db.purchases.add(purchase);

    for (const { line, lineTotal } of computed) {
      const batch = { id: uid('batch'), pharmacy_id: pharmacyId, created_at: timestamp, updated_at: timestamp, product_id: line.product_id, batch_number: line.batch_number.trim(), quantity: line.quantity, initial_quantity: line.quantity, purchase_price: line.purchase_price, selling_price: line.selling_price, manufacture_date: line.manufacture_date, expiry_date: line.expiry_date, supplier_id: supplierId };
      await db.batches.add(batch);
      await db.purchase_items.add({ id: uid('pitem'), pharmacy_id: pharmacyId, created_at: timestamp, updated_at: timestamp, purchase_id: purchase.id, product_id: line.product_id, batch_id: batch.id, quantity: line.quantity, purchase_price: line.purchase_price, selling_price: line.selling_price, discount: line.discount, tax: line.tax, line_total: lineTotal });
      await db.stock_movements.add({ id: uid('move'), pharmacy_id: pharmacyId, created_at: timestamp, updated_at: timestamp, product_id: line.product_id, batch_id: batch.id, type: 'purchase', quantity: line.quantity, before_qty: 0, after_qty: line.quantity, reference_id: purchase.id, user_id: userId });
    }
    if (purchase.remaining > 0) await db.suppliers.update(supplierId, { balance: Number(supplier.balance || 0) + purchase.remaining, updated_at: timestamp });
    await audit(userId, 'purchase', 'purchases', purchase.id, purchase);
  });
  return purchase;
}

export async function recordPayment(userId: string, partyType: 'customer' | 'supplier', partyId: string, amount: number, method: PaymentMethod, notes?: string) {
  await assertUserArea(userId, 'payments');
  const pharmacyId = getPharmacyId();
  if (!partyId || !Number.isFinite(amount) || amount <= 0) throw new Error('بيانات الدفعة غير صالحة.');
  await db.transaction('rw', [db.payments, db.customers, db.suppliers, db.sales, db.audit_logs], async () => {
    const table = partyType === 'customer' ? db.customers : db.suppliers;
    const party = await table.get(partyId);
    if (!party || party.pharmacy_id !== pharmacyId) throw new Error('العميل أو المورد غير موجود في هذه الصيدلية.');
    const balance = Number(party.balance || 0);
    if (balance <= 0) throw new Error('لا يوجد رصيد مستحق على هذا الطرف.');
    if (amount > balance) throw new Error('قيمة الدفعة أكبر من الرصيد المستحق. لا يمكن تسجيل فائض دون حساب دفعة مقدمة.');
    const timestamp = now();
    const payment = { id: uid('pay'), pharmacy_id: pharmacyId, created_at: timestamp, updated_at: timestamp, party_type: partyType, party_id: partyId, amount, date: localDate(new Date(timestamp)), method, notes };
    if (partyType === 'customer') {
      let unapplied = amount;
      const invoices = (await db.sales.where('customer_id').equals(partyId).toArray())
        .filter((sale) => sale.pharmacy_id === pharmacyId && sale.status === 'COMPLETED' && Number(sale.remaining || 0) > 0)
        .sort((left, right) => left.created_at.localeCompare(right.created_at));
      for (const invoice of invoices) {
        if (unapplied <= 0.000001) break;
        const applied = Math.min(unapplied, Number(invoice.remaining || 0));
        await db.sales.update(invoice.id, {
          paid: Number(invoice.paid || 0) + applied,
          remaining: Math.max(0, Number(invoice.remaining || 0) - applied),
          updated_at: timestamp,
        });
        unapplied -= applied;
      }
      if (unapplied > 0.000001) throw new Error('تعذر توزيع كامل الدفعة على الفواتير المستحقة؛ راجع كشف حساب العميل قبل تسجيلها.');
    }
    await db.payments.add(payment);
    await table.update(partyId, { balance: balance - amount, updated_at: timestamp });
    await audit(userId, 'payment', 'payments', payment.id, payment);
  });
}

export async function cancelPurchase(userId: string, purchaseId: string, reason: string) {
  await assertOwnerOrAdmin(userId);
  const pharmacyId = getPharmacyId();
  if (!reason.trim()) throw new Error('اكتب سبب إلغاء فاتورة الشراء.');
  await db.transaction('rw', [db.purchases, db.purchase_items, db.batches, db.stock_movements, db.suppliers, db.audit_logs], async () => {
    const purchase = await db.purchases.get(purchaseId);
    if (!purchase || purchase.pharmacy_id !== pharmacyId || purchase.status !== 'POSTED') throw new Error('فاتورة الشراء غير قابلة للإلغاء');
    if (Number(purchase.paid || 0) > 0) throw new Error('لا يمكن إلغاء فاتورة تم دفع جزء منها قبل تسجيل عملية رد المبلغ المدفوع.');
    if (purchase.supplier_id && await db.payments.where('party_id').equals(purchase.supplier_id).filter((payment) => payment.party_type === 'supplier' && payment.created_at >= purchase.created_at).count()) throw new Error('يوجد سداد لاحق للمورد ولا يمكن تحديد تخصيصه لهذه الفاتورة تلقائياً؛ راجع الحساب يدوياً.');
    const items = await db.purchase_items.where('purchase_id').equals(purchaseId).toArray();
    if (!items.length) throw new Error('لا توجد تفاصيل لفاتورة الشراء؛ تم إيقاف الإلغاء لحماية المخزون.');
    for (const item of items) {
      const batch = await db.batches.get(item.batch_id);
      if (!batch || batch.pharmacy_id !== pharmacyId || batch.quantity < item.quantity) throw new Error('لا يمكن إلغاء الشراء لأن جزءاً من الكمية تم بيعه أو تسويته.');
      const sold = await db.stock_movements.where('batch_id').equals(batch.id).filter((movement) => movement.type === 'sale').count();
      if (sold > 0) throw new Error('لا يمكن إلغاء الشراء بعد خروج كمية من التشغيلة للبيع، حتى لو عادت لاحقاً؛ يلزم تسوية مخزون موثقة.');
    }
    const supplier = purchase.supplier_id ? await db.suppliers.get(purchase.supplier_id) : undefined;
    if (purchase.remaining > 0 && (!supplier || supplier.pharmacy_id !== pharmacyId || Number(supplier.balance || 0) < purchase.remaining)) throw new Error('تعذر مطابقة رصيد المورد مع الفاتورة؛ راجع حساب المورد قبل الإلغاء.');
    const timestamp = now();
    for (const item of items) {
      const batch = await db.batches.get(item.batch_id)!;
      const after = batch!.quantity - item.quantity;
      await db.batches.update(batch!.id, { quantity: after, updated_at: timestamp });
      await db.stock_movements.add({ id: uid('move'), pharmacy_id: pharmacyId, created_at: timestamp, updated_at: timestamp, product_id: item.product_id, batch_id: batch!.id, type: 'adjustment', quantity: -item.quantity, before_qty: batch!.quantity, after_qty: after, reference_id: purchaseId, user_id: userId, notes: reason.trim() });
    }
    await db.purchases.update(purchaseId, { status: 'CANCELLED', updated_at: timestamp });
    if (purchase.remaining > 0 && supplier) await db.suppliers.update(supplier.id, { balance: Number(supplier.balance || 0) - purchase.remaining, updated_at: timestamp });
    await audit(userId, 'إلغاء فاتورة شراء', 'purchases', purchaseId, reason.trim());
  });
}
