import { useState } from 'react';
import type { User } from '../types/models';
import { downloadBackup, restoreBackup, exportCsv, downloadSafetyBackup } from '../services/backup';
import { audit } from '../services/audit';

export default function Backup({ user }: { user: User }) {
  const [message, setMessage] = useState('');
  const [safety, setSafety] = useState<Blob | null>(null);
  const [restored, setRestored] = useState(false);

  async function restore(event: any) {
    const file = event.target.files?.[0];
    if (!file) return;
    setMessage('جاري التحقق من الملف واستعادة البيانات...');
    setSafety(null); setRestored(false);
    try {
      const copy = await restoreBackup(file, user.id);
      await audit(user.id, 'restore', 'backup', file.name);
      setSafety(copy); setRestored(true);
      setMessage('تمت الاستعادة. نزّل نسخة الأمان من البيانات السابقة قبل إعادة تحميل النظام.');
    } catch (error: any) { setMessage(error?.message || 'تعذرت استعادة النسخة الاحتياطية.'); }
    event.target.value = '';
  }

  async function csv() {
    try {
      const blob = await exportCsv('products', user.id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'alnajah-products.csv'; anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (error: any) { setMessage(error?.message || 'تعذر تصدير المنتجات.'); }
  }

  async function backup() {
    try { await downloadBackup(user.id); await audit(user.id, 'backup', 'backup'); setMessage('تم تنزيل النسخة الاحتياطية. احتفظ بها خارج الجهاز.'); }
    catch (error: any) { setMessage(error?.message || 'تعذر إنشاء النسخة الاحتياطية.'); }
  }

  return <section><h1>النسخ الاحتياطي والاستيراد/التصدير</h1>
    <div className="card">
      <button onClick={backup}>تنزيل نسخة احتياطية كاملة</button>
      <button onClick={csv}>تصدير المنتجات CSV</button>
      <label className="upload">استعادة من ملف JSON<input hidden type="file" accept="application/json,.json" onChange={restore} /></label>
      <p>قبل الاستعادة يتم التحقق من الملف وإنشاء نسخة أمان من بيانات الجهاز الحالية. لا تغلق الصفحة أثناء العملية.</p>
    </div>
    {message && <div className="alert">{message}</div>}
    {restored && safety && <div className="card"><h3>الاستعادة تمت</h3><p>حمّل نسخة الأمان أولاً. بعد ذلك أعد تحميل النظام حتى يتم تحديث الجلسة وبيانات الصيدلية.</p><button onClick={() => downloadSafetyBackup(safety)}>تحميل نسخة الأمان السابقة</button><button className="primary" onClick={() => window.location.reload()}>إعادة تحميل النظام</button></div>}
  </section>;
}
