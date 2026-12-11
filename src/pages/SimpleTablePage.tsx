import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../services/db';
import { addExpense } from '../services/finance';
import type { User } from '../types/models';
import { money } from '../utils/ids';

export default function SimpleTablePage({ title, creatable, user }: { title: string; creatable?: boolean; user: User }) {
  const rows = useLiveQuery(() => db.expenses.where('pharmacy_id').equals(user.pharmacy_id).toArray(), [user.pharmacy_id]) || [];
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('أخرى');
  const [description, setDescription] = useState('');
  const [message, setMessage] = useState('');

  async function add(event: React.FormEvent) {
    event.preventDefault();
    setMessage('');
    try {
      await addExpense(user.id, Number(amount), category, description);
      setAmount(''); setDescription(''); setMessage('تم تسجيل المصروف.');
    } catch (error: any) { setMessage(error?.message || 'تعذر تسجيل المصروف.'); }
  }

  return <section>
    <h1>{title}</h1>
    {creatable && <form className="card formgrid" onSubmit={add}>
      <input type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="المبلغ" required />
      <select value={category} onChange={(e) => setCategory(e.target.value)}><option>أخرى</option><option>إيجار</option><option>رواتب</option><option>كهرباء ومياه</option><option>نقل ومواصلات</option><option>صيانة</option><option>رسوم</option></select>
      <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="وصف المصروف (اختياري)" />
      <button>إضافة مصروف</button>
      {message && <div className="alert">{message}</div>}
    </form>}
    <div className="card"><table><thead><tr><th>التاريخ</th><th>البند</th><th>الوصف</th><th>المبلغ</th></tr></thead><tbody>
      {rows.sort((a, b) => b.created_at.localeCompare(a.created_at)).map((row) => <tr key={row.id}><td>{row.date}</td><td>{row.category}</td><td>{row.description || ''}</td><td>{money(row.amount)}</td></tr>)}
    </tbody></table>{!rows.length && <p className="empty">لا توجد مصروفات.</p>}</div>
  </section>;
}
