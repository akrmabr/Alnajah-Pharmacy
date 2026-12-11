import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../services/db';
import type { User } from '../types/models';
import { adjustStock, saveBatch } from '../services/inventory';

export default function Inventory({ user }: { user: User }) {
  const products = useLiveQuery(() => db.products.where('pharmacy_id').equals(user.pharmacy_id).toArray(), [user.pharmacy_id]) || [];
  const batches = useLiveQuery(() => db.batches.where('pharmacy_id').equals(user.pharmacy_id).toArray(), [user.pharmacy_id]) || [];
  const [form, setForm] = useState<any>({});
  const [message, setMessage] = useState('');
  async function add(event: React.FormEvent) {
    event.preventDefault(); setMessage('');
    try { await saveBatch(user.id, { ...form, quantity: Number(form.quantity), purchase_price: Number(form.purchase_price), selling_price: Number(form.selling_price) }); setForm({}); setMessage('تمت إضافة التشغيلة وتسجيل حركة المخزون.'); }
    catch (error: any) { setMessage(error?.message || 'تعذر إضافة التشغيلة.'); }
  }
  async function increase(productId: string, batchId: string) {
    try { await adjustStock(user.id, productId, batchId, 1, 'adjustment', 'تسوية يدوية بإضافة وحدة'); }
    catch (error: any) { setMessage(error?.message || 'تعذر تسوية المخزون.'); }
  }
  return <section><h1>المخزون والتشغيلات</h1>
    <form className="card formgrid" onSubmit={add}>
      <select required value={form.product_id || ''} onChange={(event) => setForm({ ...form, product_id: event.target.value })}><option value="">اختر الدواء</option>{products.map((product) => <option key={product.id} value={product.id}>{product.arabic_name}</option>)}</select>
      {['batch_number', 'quantity', 'purchase_price', 'selling_price', 'expiry_date'].map((key) => <input key={key} required={['batch_number', 'quantity', 'purchase_price', 'selling_price'].includes(key)} min={['quantity', 'purchase_price', 'selling_price'].includes(key) ? 0 : undefined} step={['quantity', 'purchase_price', 'selling_price'].includes(key) ? '0.01' : undefined} type={key === 'expiry_date' ? 'date' : ['purchase_price', 'selling_price', 'quantity'].includes(key) ? 'number' : 'text'} value={form[key] ?? ''} onChange={(event) => setForm({ ...form, [key]: event.target.value })} placeholder={{ batch_number: 'رقم التشغيلة', quantity: 'الكمية', purchase_price: 'سعر الشراء', selling_price: 'سعر البيع', expiry_date: 'تاريخ الصلاحية' }[key]} />)}
      <button disabled={!products.length}>إضافة تشغيلة</button>
    </form>
    {message && <div className="alert">{message}</div>}
    <div className="card"><table><thead><tr><th>المنتج</th><th>التشغيلة</th><th>الكمية</th><th>الصلاحية</th><th>تسوية</th></tr></thead><tbody>
      {batches.map((batch) => <tr key={batch.id}><td>{products.find((product) => product.id === batch.product_id)?.arabic_name}</td><td>{batch.batch_number}</td><td>{batch.quantity}</td><td>{batch.expiry_date}</td><td><button onClick={() => increase(batch.product_id, batch.id)}>+1</button></td></tr>)}
    </tbody></table>{!batches.length && <p className="empty">لا توجد تشغيلات بعد.</p>}</div>
  </section>;
}
