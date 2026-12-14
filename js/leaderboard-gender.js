// (v9.533) نوع المتصدرين (ولد/بنت) للأفاتار فقط. قراءة بس: مبيجدّدش التوكن ومبيكتبش في الجلسة، وأي فشل = null.
import * as db from './db.js';
import {SUPABASE_URL as BASE,SUPABASE_ANON_KEY as KEY} from './config.js';
const CACHE='top3g';
export const cached=async()=>{ try{ return (await db.get(CACHE))||{}; }catch(e){ return {}; } };
export async function fetchGenders(bookIds,keyOf,grade){
  try{
    const a=await db.get('sbAuth');   // الجلسة اللي sync.js حافظها
    if(!a||!a.access||!(a.exp>Date.now()/1000)||!navigator.onLine) return null;
    const r=await fetch(BASE+'/rest/v1/rpc/top3_genders',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+a.access,'Content-Type':'application/json'},body:JSON.stringify({p_books:bookIds,p_grade:String(grade||'')})});
    if(!r.ok) return null;
    const rows=await r.json(); if(!Array.isArray(rows)) return null;
    const out={}; rows.forEach((x)=>{ if(x&&(x.gender==='ولد'||x.gender==='بنت')) out[keyOf(x.name,x.grade)]=x.gender; });
    await db.set(CACHE,out).catch(()=>{});
    return out;
  }catch(e){ return null; }
}
