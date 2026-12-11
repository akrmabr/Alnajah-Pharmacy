import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../services/db';
import { saveProduct, setProductActive } from '../services/inventory';
import type { User } from '../types/models';
import { money } from '../utils/ids';

const labels: Record<string, string> = { arabic_name: 'اسم الدواء', english_name: 'الاسم الإنجليزي', generic_name: 'الاسم العلمي', barcode: 'الباركود', alternative_barcode: 'باركود بديل', sku: 'رمز الصنف', category: 'الفئة', manufacturer: 'الشركة المصنعة', purchase_price: 'سعر الشراء', selling_price: 'سعر البيع', reorder_level: 'حد إعادة الطلب', tax: 'الضريبة %' };
const empty = { arabic_name: '', english_name: '', generic_name: '', barcode: '', alternative_barcode: '', sku: '', category: '', manufacturer: '', purchase_price: '', selling_price: '', reorder_level: '', tax: '', active: true };

export default function Products({ user }: { user: User }) {
  const rows = useLiveQuery(() => db.products.where('pharmacy_id').equals(user.pharmacy_id).toArray(), [user.pharmacy_id]) || [];
  const [form, setForm] = useState<any>(empty);
  const [message, setMessage] = useState('');
  async function save(event: React.FormEvent) {
    event.preventDefault(); setMessage('');
    try { await saveProduct(user.id, { ...form, purchase_price: Number(form.purchase_price), selling_price: Number(form.selling_price), reorder_level: Number(form.reorder_level), tax: Number(form.tax || 0), active: form.active !== false }); setForm(empty); setMessage('تم حفظ المنتج.'); }
    catch (error: any) { setMessage(error?.message || 'تعذر حفظ المنتج.'); }
  }
  async function toggle(id: string, active: boolean) {
    setMessage('');
    try { await setProductActive(user.id, id, active); }
    catch (error: any) { setMessage(error?.message || 'تعذر تحديث حالة المنتج.'); }
  }
  return <section><h1>المنتجات</h1>
    <form className="card formgrid" onSubmit={save}>
      {Object.keys(labels).map((key) => <input key={key} type={['purchase_price', 'selling_price', 'reorder_level', 'tax'].includes(key) ? 'number' : 'text'} min={['purchase_price', 'selling_price', 'reorder_level', 'tax'].includes(key) ? 0 : undefined} step={['purchase_price', 'selling_price', 'reorder_level', 'tax'].includes(key) ? '0.01' : undefined} value={form[key] ?? ''} onChange={(event) => setForm({ ...form, [key]: event.target.value })} placeholder={labels[key]} />)}
      <button>{form.id ? 'حفظ التعديل' : 'حفظ المنتج'}</button>{form.id && <button type="button" className="ghost" onClick={() => setForm(empty)}>إلغاء التعديل</button>}
    </form>
    {message && <div className="alert">{message}</div>}
    <div className="card"><table><thead><tr><th>الاسم</th><th>باركود</th><th>شراء</th><th>بيع</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody>
      {rows.map((product) => <tr key={product.id}><td>{product.arabic_name}</td><td>{product.barcode}</td><td>{money(product.purchase_price)}</td><td>{money(product.selling_price)}</td><td><span className={`status ${product.active ? 'ok' : 'bad'}`}>{product.active ? 'نشط' : 'غير نشط'}</span></td><td><button onClick={() => setForm({ ...empty, ...product })}>تعديل</button><button className="ghost" onClick={() => toggle(product.id, !product.active)}>{product.active ? 'تعطيل' : 'تفعيل'}</button></td></tr>)}
    </tbody></table>{!rows.length && <p className="empty">لا توجد منتجات بعد.</p>}</div>
  </section>;
}
