import { useLiveQuery } from 'dexie-react-hooks';
import { useState, useEffect } from 'react';
import { db } from '../services/db';
import { saveSettings } from '../services/settings';
import type { User } from '../types/models';

const labels: Record<string, string> = {
  pharmacy_name: 'اسم الصيدلية', address: 'العنوان', phone: 'الهاتف', email: 'البريد الإلكتروني', tax_number: 'الرقم الضريبي', currency_symbol: 'رمز العملة', invoice_footer: 'نص أسفل الفاتورة', default_paper: 'حجم ورق الطباعة', tax_rate: 'نسبة الضريبة', offline_grace_days: 'أيام السماح بدون إنترنت', session_timeout_minutes: 'مدة الجلسة بالدقائق',
};

export default function Settings({ user }: { user: User }) {
  const settings = useLiveQuery(() => db.settings.get('settings'), []);
  const [form, setForm] = useState<any>({});
  const [message, setMessage] = useState('');
  useEffect(() => { if (settings) setForm(settings); }, [settings]);

  function setLogo(file?: File) {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) { setMessage('اختر صورة PNG أو JPG أو WEBP لا يتجاوز حجمها 2 ميجابايت.'); return; }
    const reader = new FileReader();
    reader.onload = () => { setForm((value: any) => ({ ...value, logo: String(reader.result) })); setMessage('تم اختيار شعار الصيدلية. اضغط حفظ الإعدادات لتثبيته.'); };
    reader.onerror = () => setMessage('تعذر قراءة ملف الشعار.');
    reader.readAsDataURL(file);
  }

  async function save() {
    setMessage('');
    try { await saveSettings(user.id, { ...form, tax_rate: Number(form.tax_rate || 0), offline_grace_days: Number(form.offline_grace_days ?? 7), session_timeout_minutes: Number(form.session_timeout_minutes ?? 30) }); setMessage('تم حفظ إعدادات الصيدلية بنجاح.'); }
    catch (error: any) { setMessage(error?.message || 'تعذر حفظ الإعدادات.'); }
  }

  return <section><h1>الإعدادات</h1>
    <div className="card settings-logo-card"><div><h3>شعار الصيدلية</h3><p>هذا شعار العميل/الصيدلية ويظهر في الفاتورة فقط. شعار النجاح يبقى شعار النظام ولا يتغير.</p></div><div className="client-logo-preview">{form.logo ? <img src={form.logo} alt="شعار الصيدلية" /> : <span>لا يوجد شعار محفوظ</span>}</div><label className="upload">اختيار شعار الصيدلية<input hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setLogo(event.target.files?.[0])} /></label>{form.logo && <button className="ghost" onClick={() => setForm({ ...form, logo: '' })}>حذف شعار الصيدلية</button>}</div>
    <div className="card formgrid">{['pharmacy_name', 'address', 'phone', 'email', 'tax_number', 'currency_symbol', 'invoice_footer', 'default_paper', 'tax_rate', 'offline_grace_days', 'session_timeout_minutes'].map((key) => key === 'default_paper' ? <select key={key} value={form[key] || '80mm'} onChange={(event) => setForm({ ...form, [key]: event.target.value })}><option value="58mm">58mm</option><option value="80mm">80mm</option><option value="A4">A4</option></select> : <input key={key} value={form[key] ?? ''} onChange={(event) => setForm({ ...form, [key]: event.target.value })} placeholder={labels[key] || key} />)}<button onClick={save}>حفظ الإعدادات</button></div>
    {message && <div className="alert">{message}</div>}
  </section>;
}
