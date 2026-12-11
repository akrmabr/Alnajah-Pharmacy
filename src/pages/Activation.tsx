import { useState } from 'react';
import { validateLicense } from '../services/license';

const DEFAULT_LICENSE_SERVER = 'https://rzbpvlwpfkuxfshhpepv.supabase.co';

export default function Activation({ onActivated, hasExistingUsers = false }: { onActivated: () => void; hasExistingUsers?: boolean }) {
  const [licenseKey, setLicenseKey] = useState('');
  const [server, setServer] = useState(localStorage.getItem('alshifaa_license_endpoint') || DEFAULT_LICENSE_SERVER);
  const [showServer, setShowServer] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage('');
    setLoading(true);
    try {
      localStorage.setItem('alshifaa_license_endpoint', server);
      await validateLicense(server, licenseKey.trim());
      setMessage(hasExistingUsers ? 'تم التحقق من الترخيص بنجاح. جارٍ استعادة الدخول...' : 'تم تفعيل الترخيص بنجاح. سيتم الآن إعداد حساب مالك الصيدلية.');
      window.setTimeout(onActivated, 600);
    } catch (error: any) {
      setMessage(error?.message || 'تعذر تفعيل الترخيص. تأكد من المفتاح أو الاتصال بالإنترنت.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="onboarding">
      <form onSubmit={submit} className="onboarding-card">
        <img src="brand-logo.png" alt="النجاح لإدارة الصيدليات" />
        <h1>تفعيل الترخيص</h1>
        <p>{hasExistingUsers ? 'انتهت صلاحية الترخيص أو تعذر التحقق منه. أدخل مفتاحاً صالحاً لاستعادة إمكانية تسجيل الدخول.' : 'أدخل مفتاح الترخيص الذي حصلت عليه من مزود النظام لتشغيل النسخة على هذا الجهاز.'}</p>
        <input
          value={licenseKey}
          onChange={(e) => setLicenseKey(e.target.value)}
          placeholder="مفتاح الترخيص"
          autoComplete="off"
          required
        />
        {showServer && (
          <input
            value={server}
            onChange={(e) => setServer(e.target.value)}
            placeholder="رابط خادم التراخيص"
            dir="ltr"
            required
          />
        )}
        <button className="primary" disabled={loading}>{loading ? 'جاري التفعيل...' : 'تفعيل النسخة'}</button>
        <button type="button" className="link-button" onClick={() => setShowServer(!showServer)}>
          إعدادات خادم التراخيص
        </button>
        {message && <div className="alert">{message}</div>}
        <div className="login-support">الدعم والمبيعات: <a href="tel:0121164581">0121164581</a> — واتساب: <a href="https://wa.me/249969696787">0969696787</a></div>
      </form>
    </div>
  );
}
