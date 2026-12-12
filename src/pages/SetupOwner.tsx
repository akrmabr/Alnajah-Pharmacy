import { useEffect, useState } from 'react';
import { createInitialOwner, usersCount } from '../services/auth';
import { getCachedLicense } from '../services/license';
import { cloudSignUp, bindCurrentDevice } from '../services/cloudAuth';
import type { User } from '../types/models';

export default function SetupOwner({ onDone, onExisting }: { onDone: (user: User) => void; onExisting: () => void }) {
  const license = getCachedLicense();
  const [form, setForm] = useState({
    pharmacyName: license?.pharmacy_name || '',
    ownerName: license?.owner_name || '',
    email: license?.owner_email || '',
    phone: '',
    password: '',
    confirm: '',
  });
  const [message, setMessage] = useState('');

  useEffect(() => {
    usersCount().then((count) => {
      if (count > 0) onExisting();
    });
  }, [onExisting]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage('');
    if (form.password.length < 12) return setMessage('كلمة المرور يجب ألا تقل عن 12 حرفاً.');
    if (form.password !== form.confirm) return setMessage('تأكيد كلمة المرور غير مطابق.');
    try {
      await cloudSignUp(form.email.trim(),form.password,form.ownerName.trim());
      await bindCurrentDevice(form.pharmacyName.trim(),form.ownerName.trim(),form.phone.trim());
      const user = await createInitialOwner({
        pharmacyName: form.pharmacyName.trim(),
        ownerName: form.ownerName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
      });
      onDone(user);
    } catch (error: any) {
      const text = error?.message || 'تعذر إنشاء حساب المالك.';
      setMessage(text);
      if (text.includes('مسبقاً') || text.includes('تحقق من بريدك الإلكتروني')) {
        setTimeout(onExisting, 1200);
      }
    }
  }

  const set = (key: string, value: string) => setForm((f) => ({ ...f, [key]: value }));

  return (
    <div className="onboarding">
      <form onSubmit={submit} className="onboarding-card owner-setup">
        <img src="brand-logo.png" alt="النجاح لإدارة الصيدليات" />
        <h1>إعداد حساب مالك الصيدلية</h1>
        <p>بعد تفعيل الترخيص، أنشئ حساب مالك سحابي يتيح الدخول من الأجهزة المصرح بها ومشاركة بيانات الصيدلية.</p>
        <input value={form.pharmacyName} onChange={(e) => set('pharmacyName', e.target.value)} placeholder="اسم الصيدلية" required />
        <input value={form.ownerName} onChange={(e) => set('ownerName', e.target.value)} placeholder="اسم المالك" required />
        <input value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="البريد الإلكتروني" type="email" required />
        <input value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="رقم الهاتف" inputMode="tel" />
        <input value={form.password} onChange={(e) => set('password', e.target.value)} placeholder="كلمة المرور" type="password" autoComplete="new-password" required />
        <input value={form.confirm} onChange={(e) => set('confirm', e.target.value)} placeholder="تأكيد كلمة المرور" type="password" autoComplete="new-password" required />
        <button className="primary">إنشاء الحساب والدخول</button>
        {message && <div className="alert">{message}</div>}
        {message.includes('مسبقاً') && <button type="button" className="ghost" onClick={onExisting}>الانتقال إلى تسجيل الدخول</button>}
        <div className="login-support">الدعم والمبيعات: <a href="tel:0121164581">0121164581</a> — واتساب: <a href="https://wa.me/249969696787">0969696787</a></div>
      </form>
    </div>
  );
}
