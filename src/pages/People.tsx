import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../services/db';
import type { User } from '../types/models';
import { money } from '../utils/ids';
import { saveParty } from '../services/people';

const labels: Record<string, string> = { name: 'الاسم', phone: 'رقم الهاتف', address: 'العنوان', email: 'البريد الإلكتروني', company: 'الشركة', notes: 'ملاحظات', credit_limit: 'حد الائتمان' };
const blank = { name: '', phone: '', address: '', email: '', company: '', notes: '', credit_limit: 0 };

export default function People({ type, user }: { type: 'customers' | 'suppliers'; user: User }) {
  const rows = useLiveQuery(() => (db as any)[type].where('pharmacy_id').equals(user.pharmacy_id).toArray(), [type, user.pharmacy_id]) || [];
  const [form, setForm] = useState<any>(blank);
  const [message, setMessage] = useState('');
  async function save(event: React.FormEvent) {
    event.preventDefault(); setMessage('');
    try { await saveParty(user.id, type, form); setForm(blank); setMessage('تم حفظ البيانات.'); }
    catch (error: any) { setMessage(error?.message || 'تعذر حفظ البيانات.'); }
  }
  return <section><h1>{type === 'customers' ? 'العملاء' : 'الموردون'}</h1>
    <form className="card formgrid" onSubmit={save}>{['name', 'phone', 'address', 'email', 'company', 'notes', 'credit_limit'].filter((key) => type === 'suppliers' || !['company'].includes(key)).map((key) => <input key={key} type={key === 'credit_limit' ? 'number' : 'text'} min={key === 'credit_limit' ? 0 : undefined} value={form[key] ?? ''} onChange={(event) => setForm({ ...form, [key]: event.target.value })} placeholder={labels[key] || key} />)}<button>{form.id ? 'حفظ التعديل' : 'حفظ'}</button>{form.id && <button type="button" className="ghost" onClick={() => setForm(blank)}>إلغاء التعديل</button>}</form>
    {message && <div className="alert">{message}</div>}
    <div className="card"><table><thead><tr><th>الاسم</th><th>الهاتف</th><th>الرصيد</th><th>إجراءات</th></tr></thead><tbody>{rows.map((row: any) => <tr key={row.id}><td>{row.name}</td><td>{row.phone}</td><td>{money(row.balance)}</td><td><button onClick={() => setForm({ ...blank, ...row })}>تعديل</button></td></tr>)}</tbody></table>{!rows.length && <p className="empty">لا توجد بيانات.</p>}</div>
  </section>;
}
