import { createClient } from '@supabase/supabase-js';
import { setPharmacyId, db } from './db';
import { getCachedLicense, getDeviceId } from './license';
const URL=import.meta.env.VITE_SUPABASE_URL as string;
const KEY=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
const client=createClient(URL||'https://rzbpvlwpfkuxfshhpepv.supabase.co',KEY||'sb_publishable_rmhLZWTTsyjGobIGLc2I1Q_FBNSqVMQ',{auth:{persistSession:true,autoRefreshToken:true}});
export function authClient(){return client;}
export async function bindCurrentDevice(pharmacyName:string,ownerName:string,phone=''){
 const license=getCachedLicense(); if(!license?.license_key)throw new Error('فعّل الترخيص على هذا الجهاز أولاً.');
 const {data:{session}}=await client.auth.getSession(); if(!session)throw new Error('سجّل الدخول إلى الحساب السحابي أولاً.');
 const deviceId=await getDeviceId();
 const {data,error}=await client.functions.invoke('register-pharmacy-owner',{body:{license_key:license.license_key,device_id:deviceId,pharmacy_name:pharmacyName,owner_name:ownerName,phone}});
 if(error)throw new Error(data?.error||error.message||'تعذر ربط الصيدلية.');
 if(!data?.pharmacy_id)throw new Error('لم يرجع الخادم معرّف الصيدلية.');
 setPharmacyId(data.pharmacy_id);
 await db.settings.update('settings',{pharmacy_id:data.pharmacy_id,pharmacy_name:data.pharmacy_name||pharmacyName,updated_at:new Date().toISOString()});
 return {user:session.user,pharmacyId:data.pharmacy_id};
}
export async function cloudSignUp(email:string,password:string,name:string){
 const {data,error}=await client.auth.signUp({email,password,options:{data:{full_name:name}}});
 if(error)throw error;
 if(!data.session)throw new Error('تم إنشاء الحساب. تحقق من بريدك الإلكتروني لتأكيده، ثم سجّل الدخول من الشاشة التالية.');
 return data.user;
}
export async function cloudSignIn(email:string,password:string){
 const {data,error}=await client.auth.signInWithPassword({email,password});
 if(error)throw new Error('البريد الإلكتروني أو كلمة المرور غير صحيحة، أو لم يتم تأكيد البريد.');
 return data.user;
}
