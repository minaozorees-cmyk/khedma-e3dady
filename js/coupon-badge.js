// (v9.551.8) رصيد الكوبونات للمخدوم في كل مكان: شارة 🎟️ ثابتة في الشريط العلوي + كارت الرصيد عند الفتح + تسلسل «بعد إرسال النتيجة».
// عرض فقط: الحساب كله على السيرفر (my_coupon_balance عن طريق SY.couponFetch). مفيش SQL ولا لمس للخصم أو الأرقام التسلسلية.
// الكاش نفس مفتاح «حسابي» (u:<id>:coupons)، وآخر رصيد اتشاف تحت u:<id>:coupons_seen.
// لو coupon_student_visible مقفول (couponFetch ← visible:false) أو الاسم مكرر أو الرصيد سالب (review) ← كل العناصر تختفي.
import * as db from './db.js';
import * as SY from './sync.js';
import {parse,cardHtml} from '../modules/me/wallet.js';
import {FLY_MS} from './celebrate.js';

const CK='coupons', SEEN='coupons_seen';
export const PER_CHAPTER=10;                         // الإصحاح = ١٠ كوبونات (أول محاولة فقط، من السيرفر)
export const MS_OPEN=3000, MS_PLUS=1300, MS_COUNT=1200, MS_HOLD=500, MS_FLY=700, MS_QUICK=1200, MS_TOAST=3500;
const int=(v)=>{ const x=Math.trunc(Number(v)); return Number.isFinite(x)?x:0; };
export const en=(v)=>Number(v).toLocaleString('en-US');
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const doc=()=>typeof document!=='undefined'?document:null;
export const reduced=()=>{ try{ return !!(typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches); }catch(e){ return false; } };

// ===== منطق نقي (متختبر) =====
// يتعرض بس لو الميزة شغّالة ومفيش مراجعة (اسم مكرر / رصيد سالب)
export const showable=(s)=>!!s&&s.visible===true&&!s.review&&Number.isFinite(Number(s.balance));
// يوم القاهرة YYYY-MM-DD
export const dayKey=(d=new Date())=>{ try{ return d.toLocaleDateString('en-CA',{timeZone:'Africa/Cairo'}); }catch(e){ return d.toISOString().slice(0,10); } };
// كارت الفتح: أول مرة، أو أول مرة في اليوم، أو لما الرصيد اتغيّر من آخر مرة اتشاف
export const openCardDue=(seen,balance,today)=>!seen||int(seen.bal)!==int(balance)||String(seen.day)!==String(today);
// «+10»: فرق «المكسوب» (earned) بس، مش الرصيد (عشان إضافات الخدمة والصرف ما تتحسبش كإصحاح). لازم يكون ≥ ١٠
export function gainOf(before,after){
  if(!showable(before)||!showable(after)) return 0;
  return int(after.earned)-int(before.earned)>=PER_CHAPTER?PER_CHAPTER:0;
}

// ===== الحالة =====
let cur=null, started=new Set(), openShown=new Set(), done=new Set(), flying=false;
const badge=()=>{ const d=doc(); return d?d.getElementById('cpBadge'):null; };

// ===== التخزين =====
async function cached(pid){ try{ const c=await db.getAt(pid,CK); return c&&parse(c.data); }catch(e){ return null; } }
async function fetchFresh(pid){
  try{ const j=typeof SY.couponFetch==='function'?await SY.couponFetch(pid):null; return j===false?{visible:false}:parse(j); }catch(e){ return null; }   // null = أوفلاين/فشل
}
const store=(pid,s)=>{ try{ return db.setAt(pid,CK,{at:Date.now(),data:s}).catch(()=>{}); }catch(e){} };
const getSeen=async(pid)=>{ try{ return await db.getAt(pid,SEEN); }catch(e){ return null; } };
const setSeen=(pid,s)=>{ try{ return db.setAt(pid,SEEN,{bal:int(s.balance),day:dayKey()}).catch(()=>{}); }catch(e){} };

// ===== الشارة =====
export function paintBadge(s,{reveal=true}={}){
  const b=badge(); if(!b) return;
  if(!showable(s)){ b.hidden=true; b.textContent=''; return; }
  b.innerHTML='<span class="ic" aria-hidden="true">🎟️</span><b>'+en(s.balance)+'</b>';
  b.setAttribute('aria-label','رصيدك '+en(s.balance)+' كوبون');
  b.hidden=false; b.style.opacity=reveal?'':'0';
}
function popBadge(){ const b=badge(); if(!b||b.hidden) return; b.style.opacity=''; if(reduced()) return; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); setTimeout(()=>{ try{ b.classList.remove('pop'); }catch(e){} },700); }

function ensureCss(){   // كارت الرصيد بيستخدم .cp-card من css/me.css (نفس id بتاع me/index.js عشان ما يتحمّلش مرتين)
  const d=doc(); if(!d||d.getElementById('me-css')) return;
  const l=d.createElement('link'); l.id='me-css'; l.rel='stylesheet';
  try{ l.href=new URL('../css/me.css',import.meta.url).href; }catch(e){ l.href='css/me.css'; }
  d.head.appendChild(l);
}
const rm=(e)=>{ try{ e&&e.remove(); }catch(x){} };
const topY=()=>{ const t=doc()&&doc().querySelector('.topbar'); return t?Math.round(t.getBoundingClientRect().bottom):56; };

// ===== «+N» =====
export async function plusBurst(n){
  const d=doc(); if(!d||!d.body) return;
  const e=d.createElement('div'); e.id='cp-plus'; e.setAttribute('role','status'); e.setAttribute('aria-live','polite');
  e.innerHTML='<b>+'+en(n)+'</b><span>🎟️ كوبون</span>'; d.body.appendChild(e);
  e.className=reduced()?'still':'go';
  await sleep(reduced()?MS_QUICK:MS_PLUS); rm(e);
}

// ===== كارت الرصيد =====
function mkCard(s,startAt){
  const d=doc(); ensureCss();
  const wrap=d.createElement('div'); wrap.id='cp-pop'; wrap.setAttribute('role','status');
  wrap.innerHTML='<div class="cp-pop-in">'+cardHtml(s)+'</div>';
  wrap.style.top=(topY()+12)+'px';
  const num=wrap.querySelector('.num'); if(num&&startAt!=null) num.textContent=en(startAt);
  d.body.appendChild(wrap); return wrap;
}
async function countUp(el,from,to,ms){
  if(!el) return;
  if(reduced()||from===to||typeof requestAnimationFrame!=='function'){ el.textContent=en(to); return; }
  await new Promise((res)=>{ const t0=Date.now(); const step=()=>{ const k=Math.min(1,(Date.now()-t0)/ms), e=1-Math.pow(1-k,3); el.textContent=en(Math.round(from+(to-from)*e)); if(k<1) requestAnimationFrame(step); else res(); }; requestAnimationFrame(step); });
}
// كارت الفتح: ثابت ٣ ثواني (من غير طيران)، ولمسة تقفله. بعدها بنسجّل إنه اتشاف
export async function showOpenCard(pid,s){
  const d=doc(); if(!d||!d.body||!showable(s)||d.getElementById('cp-pop')) return;
  const e=mkCard(s,null); let closed=false; const close=()=>{ if(closed) return; closed=true; e.classList.add('out'); setTimeout(()=>rm(e),reduced()?0:300); };
  e.addEventListener('click',close); setSeen(pid,s);
  await sleep(MS_OPEN); close();
}
// كارت بعد الإرسال: يعدّ من ٠ للرقم الفعلي ثم يطير ناحية الشارة. reduced: يظهر ويختفي بسرعة والرقم فوري
async function sendCard(s){
  const d=doc(); if(!d||!d.body) return;
  rm(d.getElementById('cp-pop'));
  const quick=reduced(), e=mkCard(s,quick?s.balance:0), num=e.querySelector('.num');
  let skip=false; e.addEventListener('click',()=>{ skip=true; });
  paintBadge(s,{reveal:false});   // الشارة تتجهّز بالرقم النهائي (مخفية) عشان نعرف مكان الطيران حتى لو أول ظهور
  if(quick){ await sleep(MS_QUICK); rm(e); paintBadge(s); return; }
  await countUp(num,0,int(s.balance),skip?0:MS_COUNT); if(!skip) await sleep(MS_HOLD);
  const b=badge(), inn=e.querySelector('.cp-pop-in')||e;
  try{
    if(b&&!b.hidden){
      const r=inn.getBoundingClientRect(), t=b.getBoundingClientRect();
      const dx=(t.left+t.width/2)-(r.left+r.width/2), dy=(t.top+t.height/2)-(r.top+r.height/2), sc=Math.max(.06,t.width/r.width);
      inn.style.transition='transform '+MS_FLY+'ms cubic-bezier(.5,0,.8,.4),opacity '+MS_FLY+'ms ease-in';
      void inn.offsetWidth; inn.style.transform='translate('+Math.round(dx)+'px,'+Math.round(dy)+'px) scale('+sc.toFixed(3)+')'; inn.style.opacity='.15';
      await sleep(MS_FLY+60);
    }
  }catch(x){}
  rm(e); paintBadge(s); popBadge();
}
// تنبيه صغير (مثلاً «+10 هتتضاف بعد المزامنة»)
export function toast(text){
  const d=doc(); if(!d||!d.body) return; rm(d.getElementById('cp-toast'));
  const e=d.createElement('div'); e.id='cp-toast'; e.setAttribute('role','status'); e.textContent=text; e.style.top=(topY()+10)+'px'; d.body.appendChild(e);
  setTimeout(()=>rm(e),MS_TOAST);
}

// ===== نقط الدخول =====
// من الراوتر (مخدوم): الشارة من الكاش فوراً، وبعدين السيرفر، وكارت الفتح مرة واحدة لكل فتحة تطبيق لو مستحق
export async function start(profile){
  if(!profile||!profile.id){ stop(); return; }
  const pid=profile.id; if(cur!==pid){ cur=pid; }
  const c=await cached(pid); if(c&&cur===pid&&!flying) paintBadge(c);
  if(started.has(pid)) return; started.add(pid);
  const s=await fetchFresh(pid);
  if(cur!==pid) return;
  if(!s) return;   // أوفلاين/فشل: الشارة تفضل من الكاش ومفيش كارت
  await store(pid,s); if(!flying) paintBadge(s);
  if(!showable(s)||openShown.has(pid)) return; openShown.add(pid);
  if(openCardDue(await getSeen(pid),s.balance,dayKey())){ await sleep(2400); if(cur===pid&&!flying) await showOpenCard(pid,s); }   // بعد رسالة الترحيب (٢ ثانية)
}
export function stop(){ cur=null; const b=badge(); if(b){ b.hidden=true; b.textContent=''; } rm(doc()&&doc().getElementById('cp-pop')); }
// من شاشة الامتحان لما المخدوم يفتح إصحاح: نجدّد الكاش في الخلفية عشان «قبل» يبقى طازة
export function warm(profile){ if(!profile||!profile.id) return; const pid=profile.id; fetchFresh(pid).then((s)=>{ if(s) store(pid,s); }).catch(()=>{}); }
// الرصيد المحفوظ (للاستخدام كـ«قبل» في الإرسال)
export const snapshot=(profile)=>profile&&profile.id?cached(profile.id):Promise.resolve(null);
// تسلسل ما بعد «إرسال النتيجة» (المحاولة الأولى فقط، أي درجة):
//   الطيارة (لو اتعرضت) ← «+10» ← كارت الرصيد بعدّ الأرقام ← يطير للشارة ← الشارة بالرقم النهائي
// synced=false (أوفلاين/لسه معلّق) ← «+10 هتتضاف بعد المزامنة» بس. أي خطأ ما بيرميش أبداً.
export async function afterSend({profile,att,before,flew,t0,synced}){
  try{
    if(!profile||!profile.id||!att||Number(att.attemptNo)!==1||done.has(att.id)) return null;
    if(!showable(before)) return null;   // الميزة مقفولة/مكرر/أول مرة من غير رصيد محفوظ ← مفيش عرض
    const pid=profile.id;
    if(!synced){ toast('+'+PER_CHAPTER+' هتتضاف بعد المزامنة'); return 'pending'; }
    const after=await fetchFresh(pid); if(!after) return null;
    await store(pid,after);
    const g=gainOf(before,after);
    if(!g){ if(!cur||cur===pid) paintBadge(after); return 0; }
    done.add(att.id); flying=true;
    try{
      if(flew&&!reduced()){ const left=FLY_MS-(Date.now()-(t0||Date.now())); if(left>0) await sleep(left); }
      await plusBurst(g);
      await sendCard(after);
    } finally { flying=false; }
    setSeen(pid,after); return g;
  }catch(e){ flying=false; return null; }
}
// تحديث من أي مكان تاني (مثلاً «حسابي» بعد ما يجيب الرصيد)
if(typeof addEventListener==='function') addEventListener('lawha:coupons',(ev)=>{ try{ const d=ev&&ev.detail; if(d&&d.profileId&&d.profileId===cur&&!flying) paintBadge(d.s); }catch(e){} });
