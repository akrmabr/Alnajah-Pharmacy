import {useState} from 'react';
import {login,createInitialOwner} from '../services/auth';
import {cloudSignIn,bindCurrentDevice} from '../services/cloudAuth';
import {getCachedLicense} from '../services/license';
import {db,getPharmacyId} from '../services/db';
import type {User} from '../types/models';
export default function Login({onLogin}:{onLogin:(u:User)=>void}){
 const [username,setU]=useState(''),[password,setP]=useState(''),[err,setErr]=useState(''),[busy,setBusy]=useState(false);
 async function submit(e:any){e.preventDefault();setErr('');setBusy(true);
  try{
   const email=username.trim().toLowerCase();
   const cloudUser=await cloudSignIn(email,password);
   const lic=getCachedLicense();
   const meta=cloudUser.user_metadata||{};
   const pharmacyName=String(lic?.pharmacy_name||'صيدليتي');
   const ownerName=String(meta.full_name||cloudUser.email||'مالك الصيدلية');
   await bindCurrentDevice(pharmacyName,ownerName);
   let local=await db.users.where('pharmacy_id').equals(getPharmacyId()).filter((u:any)=>u.email.toLowerCase()===email).first();
   if(!local)local=await createInitialOwner({pharmacyName,ownerName,email,password});
   onLogin(local);
  }catch(cloudError:any){
   try{onLogin(await login(username,password));}
   catch(localError:any){setErr(cloudError?.message||localError?.message||'تعذر تسجيل الدخول.');}
  }finally{setBusy(false);}
 }
 return <div className="login"><form onSubmit={submit} className="card"><div className="login-brand"><img src="brand-logo.png" alt="شعار النجاح لإدارة الصيدليات"/><h1>النجاح لإدارة الصيدليات</h1><p>سجّل الدخول بحسابك للوصول إلى بيانات الصيدلية من أجهزتك المصرح بها</p></div><input value={username} onChange={e=>setU(e.target.value)} placeholder="البريد الإلكتروني" autoComplete="username" type="email" required/><input type="password" value={password} onChange={e=>setP(e.target.value)} placeholder="كلمة المرور" autoComplete="current-password" required/><button disabled={busy}>{busy?'جاري تسجيل الدخول...':'تسجيل الدخول'}</button>{err&&<div className="alert">{err}</div>}<div className="login-support">الدعم والمبيعات: <a href="tel:0121164581">0121164581</a> — واتساب: <a href="https://wa.me/249969696787">0969696787</a></div></form></div>
}