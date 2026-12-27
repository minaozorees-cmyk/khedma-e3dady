// (v9.22) مواعيد فتح/قفل الإصحاحات للمخدوم + فحص الكود محلياً (Offline-First). الشبكة في sync.js، وهنا المنطق + الكاش فقط.
// الوقت: من ساعة السيرفر لو في نت، وإلا من ساعة الموبايل. الإصحاح اللي ما له ميعاد مفتوح دايماً.
// الكود: السيرفر ينشر بصمة SHA-256 (مع salt) لكل كود؛ الجهاز يخزّنها فقط (kv.accessHashes) ويقارن بها. الكود الخام ما بيوصلش الجهاز.
// الإصحاح اللي اتفتح بكود يفضل مفتوح على الجهاز (kv.accessUnlocked). المحاولات الغلط محلية (kv.code_tries_local): ١٠/ساعة.
// ⚠️ القفل حاجز واجهة: الحدّ المحلي والبصمات بيتخطّوا بمسح بيانات الموقع أو بتجريب الاحتمالات (المحتوى نفسه محلي).
import * as db from './db.js';
import * as SY from './sync.js';
const K=(bid,num)=>bid+'|'+num;
export const MAX_TRIES=10, WINDOW=3600e3;
let map={}, hashes={}, hashesAt=0, unl={}, off=0, solved=new Set();
const build=(rows)=>{ const m={}; for(const r of rows||[]){ if(!r||r.book_id==null) continue;
  const o=r.opens_at?Date.parse(r.opens_at):null, c=r.closes_at?Date.parse(r.closes_at):null;
  const rm=r.read_minutes==null?null:Number(r.read_minutes);   // (v9.502) وقت قراءة الإصحاح (دقائق) أو null = وقت السفر
  m[K(r.book_id,r.chapter_num)]={o:Number.isFinite(o)?o:null,c:Number.isFinite(c)?c:null,rm:Number.isInteger(rm)&&rm>=0&&rm<=60?rm:null}; } return m; };
const buildH=(rows)=>{ const m={}; for(const r of rows||[]){ if(r&&r.book_id!=null&&r.salt&&r.hash) m[K(r.book_id,r.chapter_num)]={s:String(r.salt),h:String(r.hash),u:r.updated_at||''}; } return m; };
// من الكاش المحلي فقط (سريع، يشتغل أوفلاين)
export async function load(){
  try{ const c=await db.get('accessCache'); if(c&&typeof c==='object') map=c; }catch(e){}
  try{ const h=await db.get('accessHashes'); if(h&&typeof h==='object'){ hashes=h.m||{}; hashesAt=h.at||0; } }catch(e){}
  try{ const u=await db.get('accessUnlocked'); if(u&&typeof u==='object') unl=u; }catch(e){}
  try{ const o=await db.getRaw('dev:accessOff'); if(o&&Number.isFinite(o.off)&&Date.now()>=o.at-60000) off=o.off; }catch(e){}   // (v9.571) آخر فرق محفوظ عن ساعة السيرفر (يتهمل لو ساعة الجهاز رجعت لورا)
}
// من السيرفر (لو فشل جزء نبقي على كاشه). يرجع true لو وصلت بيانات جديدة (مواعيد أو بصمات). استبدال كامل للقايمتين (الإلغاء بيتشال).
export async function refresh(){
  const [rows,hs,sn]=await Promise.all([SY.accessSyncTimes(),SY.accessSyncCodes(),SY.serverNow()]);
  if(sn!=null){ off=sn-Date.now(); try{ await db.setRaw('dev:accessOff',{off,at:Date.now()}); }catch(e){} }   // (v9.571) أوفلاين: سيب الفرق المحفوظ
  let got=false;
  if(Array.isArray(rows)){ map=build(rows); got=true; try{ await db.set('accessCache',map); }catch(e){} }
  if(Array.isArray(hs)){ hashes=buildH(hs); hashesAt=Date.now(); got=true; try{ await db.set('accessHashes',{m:hashes,at:hashesAt}); }catch(e){} }
  return got;
}
if(typeof addEventListener==='function') addEventListener('online',()=>{ refresh().catch(()=>{}); }); // النت رجع: حدّث
export const now=()=>Date.now()+off;
// null = مفتوح، وإلا {why:'before'|'after', at:وقت الفتح أو القفل بالمللي ثانية}
// (v9.503) إصحاح المخدوم حلّه (محاولة في النتائج) ما يتقفلش بميعاد القفل (closes_at). قبل الفتح يفضل مقفول. attempts = results.all() للحساب الحالي.
export function setSolved(attempts){
  const s=new Set(); for(const a of Array.isArray(attempts)?attempts:[]) if(a&&a.bookId!=null&&a.chapterNum>0) s.add(K(a.bookId,a.chapterNum));
  solved=s;
}
export const isSolved=(bid,num)=>solved.has(K(bid,num));
export function lock(bid,num){
  if(unl[K(bid,num)]) return null;
  const a=map[K(bid,num)]; if(!a) return null;
  const t=now();
  if(a.o!=null&&t<a.o) return {why:'before',at:a.o};
  if(a.c!=null&&t>=a.c) return solved.has(K(bid,num))?null:{why:'after',at:a.c};
  return null;
}
// (v9.46) كل المواعيد المخزّنة: [{bid,num,o,c}] (o/c بالمللي ثانية أو null) — للتنبيه المحلي البديل (chapter-alerts.js)
export function schedule(){ return Object.keys(map).map(k=>{ const i=k.lastIndexOf('|'), a=map[k]; return {bid:k.slice(0,i),num:Number(k.slice(i+1)),o:a.o,c:a.c}; }); }
export const isLocked=(bid,num)=>!!lock(bid,num);
// (v9.502) وقت قراءة الإصحاح بالدقايق لو المالك حدده، وإلا null (المستدعي يرجع لوقت السفر)
export const readMin=(bid,num)=>{ const a=map[K(bid,num)]; return a&&a.rm!=null?a.rm:null; };
// (v9.39) أقرب لحظة قادمة (فتح أو قفل) من المواعيد المخزّنة، بالمللي ثانية من الآن؛ null لو مفيش. تُستخدم لتحديث قائمة الأسفار تلقائياً عند حلول الميعاد.
export function nextChangeIn(){
  const t=now(); let best=null;
  for(const k in map){ const a=map[k]; for(const x of [a.o,a.c]) if(x!=null&&x>t&&(best==null||x<best)) best=x; }
  return best==null?null:best-t;
}
export async function markUnlocked(bid,num){ unl[K(bid,num)]=Date.now(); try{ await db.set('accessUnlocked',unl); }catch(e){} }

// ===== فحص الكود محلياً =====
export const normCode=(c)=>String(c||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
export async function sha256Hex(s){
  const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
export const hashOf=(salt,bid,num,code)=>sha256Hex(`${salt}|${bid}|${num}|${normCode(code)}`);   // نفس صيغة الـtrigger في 10-code-hashes.sql
const recent=async()=>{ let t=[]; try{ t=await db.get('code_tries_local'); }catch(e){} return (Array.isArray(t)?t:[]).filter(x=>Number.isFinite(x)&&Date.now()-x<WINDOW&&x<=Date.now()+60000); };
// يرجع: 'ok' | 'bad' | 'locked' (حدّ المحاولات) | 'nodata' (البصمات ما وصلتش الجهاز أبداً) | 'unavailable' (المتصفح ما بيدعمش SHA-256)
export async function verify(bid,num,code){
  const tries=await recent();
  if(tries.length>=MAX_TRIES) return 'locked';
  if(!normCode(code)) return 'bad';
  if(!(typeof crypto!=='undefined'&&crypto.subtle)) return 'unavailable';
  // النت متاح؟ جيب أحدث بصمات قبل الفحص (حدّ ٣ ثواني)، عشان كود اتولّد لسه حالاً
  await Promise.race([refresh().catch(()=>{}),new Promise(r=>setTimeout(r,3000))]);
  const h=hashes[K(bid,num)];
  if(!h&&!hashesAt) return 'nodata';
  const ok=!!h&&(await hashOf(h.s,bid,num,code))===h.h;
  if(ok) return 'ok';
  tries.push(Date.now()); try{ await db.set('code_tries_local',tries); }catch(e){}
  return 'bad';
}
