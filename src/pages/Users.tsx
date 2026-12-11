import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../services/db';
import { createUser, resetUserPassword, setUserActive } from '../services/auth';
import type { Role, User } from '../types/models';

const roles: { value: Role; label: string }[] = [
  { value: 'ADMIN', label: 'مدير النظام' },
  { value: 'PHARMACIST', label: 'صيدلي' },
  { value: 'CASHIER', label: 'كاشير' },
  { value: 'INVENTORY', label: 'مسؤول مخزون' },
  { value: 'ACCOUNTANT', label: 'محاسب' },
  { value: 'VIEWER', label: 'مشاهد تقارير' },
];

export default function Users({ user }: { user: User }) {
  const users = useLiveQuery(() => db.users.where('pharmacy_id').equals(user.pharmacy_id).toArray(), [user.pharmacy_id]) || [];
  const [form, setForm] = useState<any>({ name: '', email: '', username: '', password: '', role: 'CASHIER' });
  const [message, setMessage] = useState('');

  async function add(event: React.FormEvent) {
    event.preventDefault();
    setMessage('');
    try {
      await createUser(user.id, form);
      setForm({ name: '', email: '', username: '', password: '', role: 'CASHIER' });
      setMessage('تم إنشاء المستخدم بنجاح. سلّمه بيانات الدخول بطريقة آمنة.');
    } catch (error: any) { setMessage(error?.message || 'تعذر إنشاء المستخدم.'); }
  }

  async function toggle(target: User) {
    try { await setUserActive(user.id, target.id, !target.active); setMessage(target.active ? 'تم إيقاف المستخدم.' : 'تم تفعيل المستخدم.'); }
    catch (error: any) { setMessage(error?.message || 'تعذر تحديث المستخدم.'); }
  }

  async function reset(target: User) {
    const password = prompt('أدخل كلمة مرور جديدة لا تقل عن 12 حرفاً');
    if (!password) return;
    try { await resetUserPassword(user.id, target.id, password); setMessage(`تم تغيير كلمة مرور ${target.name}.`); }
    catch (error: any) { setMessage(error?.message || 'تعذر تغيير كلمة المرور.'); }
  }

  return <section>
    <h1>إدارة المستخدمين والصلاحيات</h1>
    {message && <div className="alert">{message}</div>}
    <form className="card formgrid" onSubmit={add}>
      <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="الاسم الكامل" />
      <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="البريد الإلكتروني" />
      <input required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} placeholder="اسم المستخدم" />
      <input required type="password" minLength={12} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="كلمة المرور (12 حرفاً على الأقل)" />
      <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
        {roles.filter((role) => user.role === 'OWNER' || role.value !== 'ADMIN').map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}
      </select>
      <button>إنشاء مستخدم</button>
    </form>
    <div className="card"><table><thead><tr><th>الاسم</th><th>اسم المستخدم</th><th>البريد</th><th>الدور</th><th>الحالة</th><th>الإجراءات</th></tr></thead><tbody>
      {users.map((target) => <tr key={target.id}><td>{target.name}</td><td>{target.username}</td><td>{target.email}</td><td>{roles.find((role) => role.value === target.role)?.label || (target.role === 'OWNER' ? 'المالك' : target.role)}</td><td>{target.active ? 'نشط' : 'موقوف'}</td><td>{target.id !== user.id && <><button onClick={() => toggle(target)}>{target.active ? 'إيقاف' : 'تفعيل'}</button><button className="ghost" onClick={() => reset(target)}>تغيير كلمة المرور</button></>}</td></tr>)}
    </tbody></table>{!users.length && <p className="empty">لا يوجد مستخدمون.</p>}</div>
  </section>;
}
