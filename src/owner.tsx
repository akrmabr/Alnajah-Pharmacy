import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient, Session } from '@supabase/supabase-js';
import './styles/app.css';

const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
const OWNER_EMAIL = 'akrmabrahymk@gmail.com';

function Owner() {
  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState(OWNER_EMAIL);
  const [password, setPassword] = useState('');
  const [data, setData] = useState<any>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [shownKey, setShownKey] = useState('');

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => listener.subscription.unsubscribe();
  }, []);

  async function auth(mode: 'signin' | 'signup') {
    setBusy(true); setMsg('');
    try {
      if (email.trim().toLowerCase() !== OWNER_EMAIL) throw new Error('هذا الحساب غير مخول لإدارة التراخيص.');
      const result = mode === 'signin'
        ? await supabase.auth.signInWithPassword({ email: OWNER_EMAIL, password })
        : await supabase.auth.signUp({ email: OWNER_EMAIL, password });
      if (result.error) throw result.error;
      if (mode === 'signup' && !result.data.session) setMsg('تم إنشاء الطلب. راجع بريدك لتأكيد الحساب، ثم سجّل الدخول.');
      else setMsg('تم تسجيل الدخول.');
    } catch (e: any) { setMsg(e.message || 'تعذر تسجيل الدخول'); }
    finally { setBusy(false); }
  }

  async function call(operation: string, payload: any = {}) {
    const { data: current } = await supabase.auth.getSession();
    const token = current.session?.access_token;
    if (!token) throw new Error('سجّل الدخول أولاً');
    const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/owner-control`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, authorization: `Bearer ${token}` },
      body: JSON.stringify({ operation, ...payload }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'فشلت العملية');
    return result;
  }

  async function load() {
    setBusy(true);
    try { setData(await call('dashboard')); setMsg('تم تحديث البيانات'); }
    catch (e: any) { setMsg(e.message); }
    finally { setBusy(false); }
  }

  async function createLicense() {
    const pharmacy_name = prompt('اسم الصيدلية')?.trim() || '';
    const owner_email = prompt('بريد مالك الصيدلية')?.trim() || '';
    const license_type = (prompt('نوع الترخيص: ANNUAL أو LIFETIME', 'ANNUAL') || '').trim().toUpperCase();
    const days = license_type === 'ANNUAL' ? Number(prompt('مدة الترخيص بالأيام', '365') || 365) : undefined;
    if (!pharmacy_name || !owner_email || !['ANNUAL', 'LIFETIME'].includes(license_type)) return;
    setBusy(true);
    try {
      const result = await call('create_license', { pharmacy_name, owner_email, owner_name: pharmacy_name, license_type, days });
      setShownKey(result.license_key);
      await load();
      setMsg('تم إصدار الترخيص. انسخ المفتاح من المربع الظاهر أدناه واحفظه.');
    } catch (e: any) { setMsg(e.message); }
    finally { setBusy(false); }
  }


  async function manageKey(operation: 'reveal_key' | 'rotate_key', license_id: string, pharmacy_name: string) {
    if (operation === 'rotate_key' && !confirm('سيتم استبدال مفتاح هذا الترخيص، ولن يعمل المفتاح القديم. هل تريد المتابعة؟')) return;
    setBusy(true);
    try {
      const result = await call(operation, { license_id });
      setShownKey(result.license_key);
      await load();
      setMsg((operation === 'rotate_key' ? 'تم إنشاء مفتاح بديل للصيدلية: ' : 'مفتاح الترخيص للصيدلية: ') + pharmacy_name + '. انسخه من المربع أدناه.');
    } catch (e: any) { setMsg(e.message); }
    finally { setBusy(false); }
  }

  async function operate(operation: string) {
    const license_key = prompt('أدخل مفتاح الترخيص')?.trim() || '';
    if (!license_key) return;
    const days = operation === 'extend' ? Number(prompt('عدد أيام التمديد', '365') || 365) : undefined;
    setBusy(true);
    try { const result = await call(operation, { license_key, days }); setMsg(JSON.stringify(result, null, 2)); await load(); }
    catch (e: any) { setMsg(e.message); }
    finally { setBusy(false); }
  }

  if (!session) return <main className="onboarding"><section className="onboarding-card">
    <h1>لوحة الإدارة المركزية — النجاح</h1>
    <p>الدخول محصور بحساب المدير المركزي المعتمد.</p>
    <input value={email} onChange={e => setEmail(e.target.value)} type="email" placeholder="البريد الإلكتروني" />
    <input value={password} onChange={e => setPassword(e.target.value)} type="password" placeholder="كلمة المرور" autoComplete="current-password" />
    <button disabled={busy || password.length < 8} onClick={() => auth('signin')}>تسجيل الدخول</button>
    <button className="ghost" disabled={busy || password.length < 8} onClick={() => auth('signup')}>إنشاء حساب المدير لأول مرة</button>
    {msg && <div className="alert">{msg}</div>}
  </section></main>;

  return <main>
    <h1>لوحة الإدارة المركزية — النجاح لإدارة الصيدليات</h1>
    <div className="card formgrid">
      <p>مسجل الدخول: {session.user.email}</p>
      <button disabled={busy} onClick={load}>تحديث البيانات</button>
      <button disabled={busy} onClick={createLicense}>إصدار ترخيص</button>
      <button disabled={busy} onClick={() => operate('suspend')}>إيقاف الترخيص</button>
      <button disabled={busy} onClick={() => operate('revoke')}>إلغاء الترخيص</button>
      <button disabled={busy} onClick={() => operate('extend')}>تمديد الاشتراك</button>
      <button disabled={busy} onClick={() => operate('unbind_device')}>فك ربط الجهاز</button>
      <button className="ghost" onClick={() => supabase.auth.signOut()}>تسجيل الخروج</button>
    </div>
    {msg && <pre className="card" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{msg}</pre>}
    {shownKey && <section className="card" style={{border:'2px solid #16a34a',padding:16,margin:'16px 0'}}>
      <h2>مفتاح الترخيص — احفظه الآن</h2>
      <input readOnly value={shownKey} onFocus={e=>e.currentTarget.select()} style={{width:'100%',fontSize:18,fontWeight:700,direction:'ltr',textAlign:'center'}} />
      <button onClick={async()=>{try{await navigator.clipboard.writeText(shownKey);setMsg('تم نسخ مفتاح الترخيص. احتفظ به في مكان آمن.');}catch{setMsg('حدد المفتاح داخل المربع ثم اختر نسخ من هاتفك.');}}}>نسخ المفتاح</button>
      <button className="ghost" onClick={()=>setShownKey('')}>إخفاء المفتاح</button>
    </section>}
    {data && <>
      <div className="grid cards">{Object.entries(data.stats || {}).map(([k,v]) => <div className="card stat" key={k}><span>{k}</span><b>{String(v)}</b></div>)}</div>
      <div className="card"><h3>التراخيص</h3><div style={{overflowX:'auto'}}><table><thead><tr><th>الصيدلية</th><th>البريد</th><th>النوع</th><th>الانتهاء</th><th>الحالة</th><th>الجهاز</th><th>مفتاح الترخيص</th></tr></thead><tbody>{data.licenses?.map((l:any)=><tr key={l.id}><td>{l.pharmacy_name}</td><td>{l.owner_email}</td><td>{l.license_type}</td><td>{l.expires_at || 'مدى الحياة'}</td><td>{l.status}</td><td>{l.device_id ? 'مرتبط' : 'غير مرتبط'}</td><td><button disabled={busy} onClick={() => manageKey('reveal_key', l.id, l.pharmacy_name)}>عرض / نسخ</button> <button className="ghost" disabled={busy} onClick={() => manageKey('rotate_key', l.id, l.pharmacy_name)}>إنشاء مفتاح بديل</button></td></tr>)}</tbody></table></div></div>
    </>}
  </main>;
}
createRoot(document.getElementById('owner-root')!).render(<React.StrictMode><Owner /></React.StrictMode>);
