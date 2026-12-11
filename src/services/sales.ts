import { db, getPharmacyId } from './db';
import { availableBatches } from './inventory';
import type { PaymentMethod, Sale, SaleItem } from '../types/models';
import { now, uid } from '../utils/ids';
import { audit } from './audit';
import { licenseGate } from './license';
import { assertOwnerOrAdmin, assertUserArea } from './guards';

export interface CartLine { product_id: string; quantity: number; unit_price: number; discount: number; tax: number }

export async function completeSale(userId: string, lines: CartLine[], paid: number, method: PaymentMethod, customerId?: string) {
  await assertUserArea(userId, 'pos');
  const gate = licenseGate();
  if (!gate.ok) throw new Error(gate.message);
  if (!lines.length) throw new Error('السلة فارغة');
  if (!Number.isFinite(paid) || paid < 0) throw new Error('قيمة المدفوع غير صالحة');
  for (const line of lines) {
    if (!line.product_id || !Number.isFinite(line.quantity) || line.quantity <= 0 || !Number.isFinite(line.unit_price) || line.unit_price < 0 || !Number.isFinite(line.discount) || line.discount < 0 || line.discount > line.unit_price || !Number.isFinite(line.tax) || line.tax < 0 || line.tax > 100) throw new Error('بيانات أحد أصناف الفاتورة غير صالحة');
  }

  const pharmacyId = getPharmacyId();
  const invoiceNo = `S-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  let sale!: Sale;
  await db.transaction('rw', [db.sales, db.sale_items, db.products, db.batches, db.stock_movements, db.customers, db.audit_logs], async () => {
    const products = await Promise.all(lines.map((line) => db.products.get(line.product_id)));
    if (products.some((product) => !product || product.pharmacy_id !== pharmacyId || !product.active)) throw new Error('يوجد منتج غير متاح أو لا يتبع هذه الصيدلية.');
    let subtotal = 0;
    let tax = 0;
    let discount = 0;
    let profit = 0;
    const items: SaleItem[] = [];

    for (const line of lines) {
      let remaining = line.quantity;
      const batches = await availableBatches(line.product_id);
      for (const batch of batches) {
        if (remaining <= 0) break;
        const quantity = Math.min(remaining, batch.quantity);
        const lineSubtotal = quantity * line.unit_price;
        const lineDiscount = quantity * line.discount;
        const lineTax = (lineSubtotal - lineDiscount) * (line.tax / 100);
        const cost = quantity * batch.purchase_price;
        const lineTotal = lineSubtotal - lineDiscount + lineTax;
        const before = batch.quantity;
        const after = before - quantity;
        await db.batches.update(batch.id, { quantity: after, updated_at: now() });
        items.push({ id: uid('saleitem'), pharmacy_id: pharmacyId, created_at: now(), updated_at: now(), sale_id: 'pending', product_id: line.product_id, batch_id: batch.id, quantity, unit_price: line.unit_price, discount: lineDiscount, tax: lineTax, line_total: lineTotal, cost, profit: (lineSubtotal - lineDiscount) - cost });
        subtotal += lineSubtotal;
        discount += lineDiscount;
        tax += lineTax;
        profit += (lineSubtotal - lineDiscount) - cost;
        await db.stock_movements.add({ id: uid('move'), pharmacy_id: pharmacyId, created_at: now(), updated_at: now(), product_id: line.product_id, batch_id: batch.id, type: 'sale', quantity: -quantity, before_qty: before, after_qty: after, reference_id: invoiceNo, user_id: userId });
        remaining -= quantity;
      }
      if (remaining > 0) throw new Error('الكمية غير كافية أو التشغيلة منتهية');
    }

    const total = subtotal - discount + tax;
    if (paid > total) throw new Error('المبلغ المدفوع أكبر من الإجمالي. أدخل قيمة التحصيل الفعلية بعد خصم الباقي النقدي.');
    if (!['Cash', 'Card', 'Bank', 'Credit'].includes(method)) throw new Error('طريقة الدفع غير معتمدة.');
    if (method !== 'Credit' && paid < total) throw new Error('المبلغ المدفوع أقل من إجمالي الفاتورة');
    const outstanding = total - paid;
    if (outstanding > 0 && !customerId) throw new Error('اختر عميلاً قبل تسجيل بيع آجل أو جزئي.');
    if (customerId) {
      const customer = await db.customers.get(customerId);
      if (!customer || customer.pharmacy_id !== pharmacyId) throw new Error('العميل غير موجود في هذه الصيدلية.');
      if (outstanding > 0 && Number(customer.credit_limit || 0) > 0 && Number(customer.balance || 0) + outstanding > Number(customer.credit_limit)) throw new Error('تجاوزت الفاتورة حد الائتمان المسموح لهذا العميل.');
    }
    const timestamp = now();
    sale = { id: uid('sale'), pharmacy_id: pharmacyId, created_at: timestamp, updated_at: timestamp, invoice_no: invoiceNo, customer_id: customerId, subtotal, discount, tax, total, paid, remaining: outstanding, payment_method: method, cashier_id: userId, profit, status: 'COMPLETED' };
    await db.sales.add(sale);
    for (const item of items) { item.sale_id = sale.id; await db.sale_items.add(item); }
    if (customerId && outstanding > 0) {
      const customer = await db.customers.get(customerId);
      await db.customers.update(customerId, { balance: Number(customer!.balance || 0) + outstanding, updated_at: timestamp });
    }
    await audit(userId, 'sale', 'sales', sale.id, sale);
  });
  return sale;
}

export async function cancelSale(userId: string, saleId: string, reason: string) {
  await assertOwnerOrAdmin(userId);
  const pharmacyId = getPharmacyId();
  if (!reason.trim()) throw new Error('اكتب سبب إلغاء الفاتورة.');
  await db.transaction('rw', [db.sales, db.sale_items, db.batches, db.stock_movements, db.customers, db.audit_logs], async () => {
    const sale = await db.sales.get(saleId);
    if (!sale || sale.pharmacy_id !== pharmacyId || sale.status !== 'COMPLETED') throw new Error('الفاتورة غير قابلة للإلغاء');
    if (Number(sale.paid || 0) > 0) throw new Error('لا يمكن إلغاء فاتورة تم تحصيل مبلغ منها قبل تنفيذ إجراء رد نقدي موثق.');
    if (sale.customer_id && await db.payments.where('party_id').equals(sale.customer_id).filter((payment) => payment.party_type === 'customer' && payment.created_at >= sale.created_at).count()) throw new Error('يوجد تحصيل لاحق من العميل ولا يمكن تحديد تخصيصه لهذه الفاتورة تلقائياً؛ راجع الحساب يدوياً.');
    const items = await db.sale_items.where('sale_id').equals(saleId).toArray();
    if (!items.length) throw new Error('لا توجد تفاصيل للفاتورة؛ تم إيقاف الإلغاء لحماية المخزون.');
    let customer;
    if (Number(sale.remaining || 0) > 0) {
      if (!sale.customer_id) throw new Error('الفاتورة الآجلة لا ترتبط بعميل. راجع البيانات قبل الإلغاء.');
      customer = await db.customers.get(sale.customer_id);
      if (!customer || customer.pharmacy_id !== pharmacyId || Number(customer.balance || 0) < Number(sale.remaining || 0)) throw new Error('رصيد العميل لا يطابق المبلغ المستحق للفاتورة؛ راجع الحساب قبل الإلغاء.');
    }
    const timestamp = now();
    for (const item of items) {
      const batch = await db.batches.get(item.batch_id);
      if (!batch || batch.pharmacy_id !== pharmacyId) throw new Error('تعذر العثور على تشغيلة مرتبطة بالفاتورة.');
      const after = batch.quantity + item.quantity;
      await db.batches.update(batch.id, { quantity: after, updated_at: timestamp });
      await db.stock_movements.add({ id: uid('move'), pharmacy_id: pharmacyId, created_at: timestamp, updated_at: timestamp, product_id: item.product_id, batch_id: batch.id, type: 'return', quantity: item.quantity, before_qty: batch.quantity, after_qty: after, reference_id: saleId, user_id: userId, notes: reason.trim() });
    }
    await db.sales.update(saleId, { status: 'CANCELLED', updated_at: timestamp });
    if (customer && sale.remaining > 0) await db.customers.update(customer.id, { balance: Number(customer.balance || 0) - Number(sale.remaining || 0), updated_at: timestamp });
    await audit(userId, 'sale_cancellation', 'sales', saleId, reason.trim());
  });
}
