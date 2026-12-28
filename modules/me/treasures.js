// v9.573: «أهدافي» 3ب «رحلة الكنوز» — منطق نقي (owner preview فقط في هذه النسخة).
// v9.575 (3ج+3د): العرض الفعلي للمخدوم — بيملأ #treasure الموجود جوه modules/me/index.js (كان فاضي)،
// وبيغيّر عنوانه من «— قريباً» لعنوان حقيقي. الاستدعاء من modules/me/goals.js فقط (سطر واحد) — صفر لمس
// في modules/me/index.js. طلب مستقل بالكامل (config + نتائج المخدوم + اعتماداته) — صفر لمس في js/sync.js
// أو modules/me/missions.js الداخلية؛ فشل أي جزء هنا يسيب الكارت على «قريباً» زي ما هو (نفس سلوك goals.js).
import {SUPABASE_URL as BASE, SUPABASE_ANON_KEY as KEY} from '../../js/config.js';
import * as SY from '../../js/sync.js';
import {parse as parseWallet} from './wallet.js';
import {esc} from '../../js/consts.js';

const int=(v)=>{ const x=Math.trunc(Number(v)); return Number.isFinite(x)?x:0; };
export const en=(v)=>Number(v).toLocaleString('en-US');

// ===== منطق نقي (قابل للاختبار بـNode) — زي ما هو من v9.573 =====
export function normalizeTreasureItem(it){
  if(!it||typeof it!=='object') return null;
  const title=String(it.title||'').trim(); if(!title) return null;
  const need=int(it.need); if(need<1) return null;
  const coupons=int(it.coupons); if(coupons<0) return null;
  return {id:String(it.id||''),title,need,coupons,active:it.active!==false};
}
export function normalizeTreasures(cfg){
  if(!cfg||typeof cfg!=='object') return {active:false,start:null,items:[]};
  const items=(Array.isArray(cfg.items)?cfg.items:[]).map(normalizeTreasureItem).filter(Boolean).sort((a,b)=>a.need-b.need);
  return {active:!!cfg.active, start:cfg.start?String(cfg.start):null, items};
}
// (v9.575) 4 حالات: locked (🔒 مقفول) | current (🎯 الحالي) | ready (🎁 جاهز للاستلام — وصل بس لسه ما اتعتمدش)
// | claimed (✅ تم الاستلام — المالك اعتمد الكوبونات فعلًا). approvedIds: Set بمعرّفات الكنوز المعتمدة (اختياري).
export function treasureStatus(item,chapters,nextId,approvedIds){
  const got=chapters>=item.need;
  if(got) return (approvedIds&&approvedIds.has(item.id))?'claimed':'ready';
  return item.id===nextId?'current':'locked';
}
export function nextTreasureId(items,chapters){
  const t=(items||[]).find(x=>x.need>chapters && x.active!==false);
  return t?t.id:null;
}
export const remaining=(item,chapters)=>Math.max(0,item.need-chapters);
// الكنوز المتحققة لعدد إصحاحات معين، مرتبة بالاحتياج تصاعديًا — تُستخدم في معاينة المالك
export function achieved(items,chapters){
  return (items||[]).filter(it=>it.active!==false && chapters>=it.need);
}
export const totalCoupons=(items)=>(items||[]).reduce((s,x)=>s+(Number(x.coupons)||0),0);

// ===== (v9.575) عرض المخدوم =====
function css(){ if(document.getElementById('tr-css')) return; const l=document.createElement('link'); l.id='tr-css'; l.rel='stylesheet'; l.href=new URL('../../css/treasures.css',import.meta.url).href; document.head.appendChild(l); }

async function fetchConfig(){
  if(!BASE||!KEY) return null;
  const c=new AbortController(), t=setTimeout(()=>c.abort(),6000);
  try{
    const r=await fetch(BASE+'/rest/v1/rpc/get_goal_treasures',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json'},body:'{}',signal:c.signal});
    if(!r.ok) return null;
    return normalizeTreasures(await r.json());
  }catch(e){ return null; } finally{ clearTimeout(t); }
}
// عدد الإصحاحات (أول محاولة) من start بتوقيت القاهرة — استعلام مستقل بنفس شكل نتائج المخدوم في missions.js
// (صفر لمس هناك). الحماية RLS أصلًا على جدول results (profile_id بتاعي فقط).
async function fetchMyChapters(pid,start){
  try{
    const tk=await SY.studentToken(); if(!tk) return null;
    const c=new AbortController(), t=setTimeout(()=>c.abort(),6000);
    const r=await fetch(`${BASE}/rest/v1/results?profile_id=eq.${encodeURIComponent(pid)}&attempt_no=eq.1&select=book_id,chapter_num,attempted_at&limit=3000`,
      {headers:{apikey:KEY,Authorization:'Bearer '+tk},signal:c.signal,cache:'no-store'});
    clearTimeout(t); if(!r.ok) return null;
    const rows=await r.json();
    const since=start?Date.parse(start+'T00:00:00Z'):0;
    const set=new Set();
    for(const x of rows||[]){ if(!since||Date.parse(x.attempted_at)>=since) set.add(x.book_id+'/'+x.chapter_num); }
    return set.size;
  }catch(e){ return null; }
}
// معرّفات الكنوز المعتمدة فعليًا (مش بس «وصلت») — get_my_goal_awards نفسه المستخدم في «آخر الموافقات»
async function fetchApprovedIds(pid){
  try{
    const tk=await SY.studentToken(); if(!tk) return new Set();
    const r=await fetch(BASE+'/rest/v1/rpc/get_my_goal_awards',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+tk,'Content-Type':'application/json'},body:JSON.stringify({p_profile:pid}),cache:'no-store'});
    if(!r.ok) return new Set();
    const rows=await r.json();
    return new Set((rows||[]).filter(x=>x&&x.mission==='treasure'&&x.status==='approved').map(x=>x.period));
  }catch(e){ return new Set(); }
}
async function fetchBalance(pid){
  try{ const j=typeof SY.couponFetch==='function'?await SY.couponFetch(pid):null; const s=j===false?{visible:false}:parseWallet(j); return s&&s.visible&&!s.review?int(s.balance):0; }catch(e){ return 0; }
}

const STATE_META={
  locked:{badge:'🔒 مقفول',cls:'tr-locked'},
  current:{badge:'🎯 الحالي',cls:'tr-current'},
  ready:{badge:'🎁 جاهز للاستلام',cls:'tr-ready'},
  claimed:{badge:'✅ تم الاستلام',cls:'tr-claimed'}};

function stationHtml(item,status,chapters,i,isLast){
  const m=STATE_META[status], side=i%2===0?'tr-r':'tr-l';
  const pct=Math.max(4,Math.min(100,Math.round(chapters*100/Math.max(1,item.need))));
  const bar=status==='current'?`<div class="tr-bar"><i style="width:${pct}%"></i></div><small class="tr-prog">${en(Math.min(chapters,item.need))} / ${en(item.need)} إصحاح</small>`:'';
  return `<div class="tr-st ${side} ${m.cls}">
    ${isLast?'':'<div class="tr-seg" aria-hidden="true"></div>'}
    <div class="tr-node" aria-hidden="true"><span>🗝️</span></div>
    <div class="tr-info"><span class="tr-badge">${m.badge}</span><b>${esc(item.title)}</b>
      <small>${en(item.need)} إصحاح · 🪙 ${en(item.coupons)} كوبون</small>${bar}</div>
  </div>`;
}
function journeyHtml(cfg,chapters,approvedIds,balance){
  const nextId=nextTreasureId(cfg.items,chapters);
  const done=cfg.items.filter(it=>chapters>=it.need).length;
  const stations=cfg.items.map((it,i)=>stationHtml(it,treasureStatus(it,chapters,nextId,approvedIds),chapters,i,i===cfg.items.length-1)).join('');
  const next=cfg.items.find(x=>x.id===nextId);
  const toNext=next?`<small class="tr-next">باقي ${en(remaining(next,chapters))} إصحاح للمحطة التالية ✨</small>`:'';
  return `<div class="tr-wrap" dir="rtl">
    <div class="tr-top"><b>🏆 مسارك الخاص نحو الجوائز</b><span class="tr-reach">وصلت لـ ${en(done)} من ${en(cfg.items.length)}</span></div>
    <div class="tr-bal"><small>رصيد كوبوناتك الحالي</small><b>${en(balance)} 🪙</b>${toNext}</div>
    <div class="tr-path">${stations||'<p class="hint">لسه خادمك ما حددش محطات.</p>'}</div>
    <p class="tr-foot">احفظ إصحاحات أكتر لتفتح محطات أكتر ✨</p>
  </div>`;
}

// (v9.575) بينادى من modules/me/goals.js فقط، مستقل تمامًا عن حالة «أهدافي» (الهدايا/المهمات).
// نفشل بصمت ونسيب الكارت على «قريباً» لو: الخاصية متوقفة، مفيش محطات، أو أي استعلام فشل (أوفلاين مثلًا).
export async function mountTreasureJourney(profile){
  if(!profile||!profile.id) return;
  const slot=document.getElementById('treasure'); if(!slot) return;
  const cfg=await fetchConfig();
  if(!cfg||!cfg.active||!cfg.items.length) return;   // يفضل «قريباً» زي ما هو
  const chapters=await fetchMyChapters(profile.id,cfg.start);
  if(chapters==null) return;   // فشل أوفلاين — نجرب تاني المرة الجاية، مش هنكسر الكارت
  const [approvedIds,balance]=await Promise.all([fetchApprovedIds(profile.id),fetchBalance(profile.id)]);
  css();
  slot.innerHTML=journeyHtml(cfg,chapters,approvedIds,balance);
  const titleEl=slot.closest('.tx')&&slot.closest('.tx').querySelector('b');
  if(titleEl) titleEl.innerHTML=titleEl.innerHTML.replace(/\s*[—-]\s*قريباً\s*$/,'');   // (v9.575) «— قريباً» → عنوان فعلي، من غير لمس index.js
}
