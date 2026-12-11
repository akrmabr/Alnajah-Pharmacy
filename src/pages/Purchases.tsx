import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../services/db';
import { cancelPurchase, postPurchase } from '../services/purchases';
import type { User } from '../types/models';
import { money } from '../utils/ids';

const labels: Record<string, string> = { invoice_no: 'رقم الفاتورة', batch_number: 'رقم التشغيلة', quantity: 'الكمية', purchase_price: 'سعر الشراء', selling_price: 'سعر البيع', expiry_date: 'تاريخ الصلاحية', discount: 'الخصم', tax: 'الضريبة %', paid: 'المبلغ المدفوع' };

export default function Purchases({ user }: { user: User }) {
  const products = useLiveQuery(() => db.products.where('pharmacy_id').equals(user.pharmacy_id).toArray(), [user.pharmacy_id]) || [];
  const suppliers = useLiveQuery(() => db.suppliers.where('pharmacy_id').equals(user.pharmacy_id).toArray(), [user.pharmacy_id]) || [];
  const purchases = useLiveQuery(async () => {
    const rows = await db.purchases.where('pharmacy_id').equals(user.pharmacy_id).toArray();
    return rows.sort((a, b) => String(b.created_at || b.date).localeCompare(String(a.created_at || a.date)));
  }, [user.pharmacy_id]) || [];
  const [form, setForm] = useState<any>({ invoice_no: '', paid: '', quantity: 1, discount: 0, tax: 0, supplier_id: '' });
  const [message, setMessage] = useState('');
  const quantity = Math.max(0, Number(form.quantity) || 0);
  const purchasePrice = Math.max(0, Number(form.purchase_price) || 0);
  const baseTotal = quantity * purchasePrice;
  const discount = Math.min(baseTotal, Math.max(0, Number(form.discount) || 0));
  const taxRate = Math.min(100, Math.max(0, Number(form.tax) || 0));
  const invoiceTotal = baseTotal - discount + (baseTotal - discount) * taxRate / 100;
  const paidAmount = Math.max(0, Number(form.paid) || 0);
  const remainingAmount = Math.max(0, invoiceTotal - paidAmount);
  const advanceAmount = Math.max(0, paidAmount - invoiceTotal);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setMessage('');
    try {
      await postPurchase(user.id, form.supplier_id, form.invoice_no, Number(form.paid), [{ product_id: form.product_id, batch_number: form.batch_number, quantity: Number(form.quantity), purchase_price: Number(form.purchase_price), selling_price: Number(form.selling_price), expiry_date: form.expiry_date, discount: Number(form.discount || 0), tax: Number(form.tax || 0) }]);
      setForm({ paid: '', quantity: 1, discount: 0, tax: 0, supplier_id: '' });
      setMessage('تم ترحيل فاتورة الشراء وتحديث المخزون.');
    } catch (error: any) { setMessage(error?.message || 'تعذر ترحيل فاتورة الشراء.'); }
  }

  async function cancel(id: string) {
    const reason = prompt('اكتب سبب إلغاء فاتورة الشراء');
    if (!reason) return;
    try { await cancelPurchase(user.id, id, reason); setMessage('تم إلغاء فاتورة الشراء.'); }
    catch (error: any) { setMessage(error?.message || 'تعذر إلغاء الفاتورة.'); }
  }

  return <section>
    <h1>المشتريات</h1>
    {message && <div className="alert">{message}</div>}
    {!suppliers.length && <div className="alert">أضف مورداً أولاً من صفحة الموردين قبل تسجيل فاتورة شراء.</div>}
    <form className="card formgrid" onSubmit={save}>
      <select required value={form.supplier_id || ''} onChange={(e) => setForm({ ...form, supplier_id: e.target.value })}>
        <option value="">اختر المورد</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
      </select>
      <select required value={form.product_id || ''} onChange={(e) => setForm({ ...form, product_id: e.target.value })}>
        <option value="">اختر الدواء</option>{products.map((product) => <option key={product.id} value={product.id}>{product.arabic_name}</option>)}
      </select>
      {['invoice_no', 'batch_number', 'quantity', 'purchase_price', 'selling_price', 'expiry_date', 'discount', 'tax', 'paid'].map((key) => <input key={key} required={['batch_number', 'quantity', 'purchase_price', 'selling_price'].includes(key)} type={key === 'expiry_date' ? 'date' : ['purchase_price', 'selling_price', 'quantity', 'discount', 'tax', 'paid'].includes(key) ? 'number' : 'text'} min={['quantity', 'purchase_price', 'selling_price', 'discount', 'tax', 'paid'].includes(key) ? 0 : undefined} max={key === 'tax' ? 100 : undefined} step={['purchase_price', 'selling_price', 'quantity', 'discount', 'tax', 'paid'].includes(key) ? '0.01' : undefined} value={form[key] ?? ''} onChange={(e) => setForm({ ...form, [key]: e.target.value })} placeholder={labels[key] || key} />)}
      <div className="purchase-summary" style={{ gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(145px,1fr))', gap: 10, padding: 14, border: '1px solid var(--border,#ddd)', borderRadius: 12 }}>
        <div><small>إجمالي الفاتورة</small><strong style={{ display: 'block', fontSize: 20 }}>{money(invoiceTotal)}</strong></div>
        <div><small>المبلغ المدفوع</small><strong style={{ display: 'block', fontSize: 20 }}>{money(paidAmount)}</strong></div>
        <div><small>المتبقي للمورّد</small><strong style={{ display: 'block', fontSize: 20, color: remainingAmount > 0 ? 'var(--danger,#c0392b)' : 'var(--success,#16834a)' }}>{money(remainingAmount)}</strong></div>
        {advanceAmount > 0 && <div><small>زيادة عن إجمالي الفاتورة</small><strong style={{ display: 'block', fontSize: 20 }}>{money(advanceAmount)}</strong></div>}
      </div>
      {paidAmount > invoiceTotal && <p className="alert" style={{ gridColumn: '1 / -1' }}>المبلغ المدفوع أكبر من إجمالي الفاتورة؛ خفّض المبلغ قبل الترحيل.</p>}
      <button disabled={!suppliers.length || !products.length || paidAmount > invoiceTotal}>ترحيل الشراء</button>
    </form>
    <div className="card"><table><thead><tr><th>الفاتورة</th><th>التاريخ</th><th>الإجمالي</th><th>المتبقي</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody>
      {purchases.map((purchase) => <tr key={purchase.id}><td>{purchase.invoice_no}</td><td>{purchase.date}</td><td>{money(purchase.total)}</td><td>{money(purchase.remaining)}</td><td><span className={`status ${purchase.status === 'POSTED' ? 'ok' : 'bad'}`}>{purchase.status === 'POSTED' ? 'مرحلة' : 'ملغاة'}</span></td><td>{purchase.status === 'POSTED' && <button className="danger" disabled={Number(purchase.paid||0)>0} title={Number(purchase.paid||0)>0?'رد المبلغ المدفوع غير مدعوم بعد':''} onClick={() => cancel(purchase.id)}>إلغاء</button>}</td></tr>)}
    </tbody></table>{!purchases.length && <p className="empty">لا توجد مشتريات بعد.</p>}</div>
  </section>;
}
