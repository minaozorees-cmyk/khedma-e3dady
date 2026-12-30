// v9.587: كارت «رحلة الكنوز» في «حسابي» حسب treasure_state (التاريخ والحالة من السيرفر بتوقيت القاهرة).
// الدوال النقية القديمة (v9.573) فاضلة للاختبارات. أي فشل أو أوفلاين بيسيب الكارت «قريباً».
import {SUPABASE_URL as BASE, SUPABASE_ANON_KEY as KEY} from '../../js/config.js';
import * as SY from '../../js/sync.js';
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

// ===== (v9.587) كارت المخدوم =====
const day=(d)=>String(d||'').split('-').reverse().join('/');
// منطق نقي: من رد السيرفر إلى محتوى الكارت (null = سيبه «قريباً»)
export function cardView(s,names){
  if(!s||!['date','open','resume','done','ended'].includes(s.state)) return null;
  const books=(s.books||[]).map(id=>(names&&names[id])||id).join(' · ');
  const v={title:'',lines:[],button:'',left:null};
  const result=()=>{
    v.lines.push((s.correct!=null?`الإجابات الصح: ${s.correct}/40 · `:'')+`المجموع: ${int(s.score)}/100`);
    if(s.approved) v.lines.push(`✅ اتعتمدت · الكوبونات المضافة: ${int(s.tier)} 🪙`);
    else if(int(s.tier)>0) v.lines.push(`⏳ بانتظار الاعتماد (${int(s.tier)} كوبون)`);
    else v.lines.push('المجموع أقل من 10، فمفيش كوبونات.');
  };
  if(s.state==='date'){ v.title=day(s.date); v.lines.push('استعد للرحلة ✨'); }
  else if(s.state==='open'){ v.lines.push(books); v.button='ابدأ الرحلة'; }
  else if(s.state==='resume'){ v.lines.push(books); v.button='كمّل الرحلة'; if(s.left!=null) v.left=Math.max(0,int(s.left)); }
  else if(s.state==='done') result();
  else { v.lines.push('انتهت الرحلة');
    if(s.finished||s.approved) result();
    else if(s.score!=null){ v.lines.push('محاولتك ما كملتش.'); result(); } }
  return v;
}
// آخر حالة من السيرفر بتتحفظ لكل حساب، وتظهر من غير نت للعرض بس (من غير زر شغال ولا حساب بساعة الموبايل).
const KEY_LAST=(pid)=>'treasureCard:'+pid;
function readLast(pid){ try{ return JSON.parse(localStorage.getItem(KEY_LAST(pid))); }catch(e){ return null; } }
function writeLast(pid,v){ try{ v?localStorage.setItem(KEY_LAST(pid),JSON.stringify(v)):localStorage.removeItem(KEY_LAST(pid)); }catch(e){} }
export function offlineView(v){
  if(!v||!Array.isArray(v.lines)) return null;
  return {...v,left:null,button:v.button?'محتاج نت':'',disabled:true,lines:[...v.lines,'📴 آخر حالة محفوظة — من غير نت']};
}
const leftText=(n)=>n>0?`⏱ السؤال المفتوح باقي عليه ${n} ثانية`:'⏱ وقت السؤال المفتوح خلص';

async function fetchState(pid){
  if(!BASE||!KEY||(typeof navigator!=='undefined'&&navigator.onLine===false)) return null;
  const c=new AbortController(), t=setTimeout(()=>c.abort(),6000);
  try{
    const tk=await SY.studentToken(); if(!tk) return null;
    const r=await fetch(BASE+'/rest/v1/rpc/treasure_state',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+tk,'Content-Type':'application/json'},body:JSON.stringify({p_profile:pid}),cache:'no-store',signal:c.signal});
    return r.ok?await r.json():null;
  }catch(e){ return null; } finally{ clearTimeout(t); }
}
async function bookNames(){
  try{ const {loadAll}=await import('../../js/books.js'); return Object.fromEntries((await loadAll()).books.map(b=>[b.id,b.title])); }catch(e){ return {}; }
}
function paint(v){
  const slot=document.getElementById('treasure'); if(!slot) return;
  const tx=slot.closest('.tx'), b=tx&&tx.querySelector('b'), p=tx&&tx.querySelector('p');
  if(b) b.innerHTML=b.innerHTML.replace(/\s*—[^<>]*$/,'')+(v.title?' — '+esc(v.title):'');
  if(p&&!slot.contains(p)) p.hidden=true;
  slot.innerHTML=v.lines.filter(Boolean).map(x=>`<p>${esc(x)}</p>`).join('')
    +(v.left!=null?`<p class="tr-left">${leftText(v.left)}</p>`:'')
    +(v.button?`<button type="button" class="btn tr-go"${v.disabled?' disabled':''}>${esc(v.button)}</button>`:'');
  const go=slot.querySelector('.tr-go'); if(go) go.onclick=()=>{ location.href='pages/treasure-island.html'; };
  const el=slot.querySelector('.tr-left'); if(!el||!v.left) return;
  const end=Date.now()+v.left*1000, timer=setInterval(()=>{
    const n=Math.max(0,Math.ceil((end-Date.now())/1000)); el.textContent=leftText(n);
    if(!n||!el.isConnected) clearInterval(timer);
  },1000);
}
// بينادى من modules/me/goals.js (نفس الاسم القديم، فمفيش تعديل هناك).
export async function mountTreasureJourney(profile){
  if(!profile||!profile.id||!document.getElementById('treasure')) return;
  const s=await fetchState(profile.id);
  if(!s){   // أوفلاين أو فشل الطلب: آخر حالة محفوظة، ونحدّثها لما النت يرجع
    const last=offlineView(readLast(profile.id)); if(last) paint(last);
    if(typeof window!=='undefined') window.addEventListener('online',()=>{ mountTreasureJourney(profile).catch(()=>{}); },{once:true});
    return;
  }
  if(!cardView(s)){ writeLast(profile.id,null); return; }   // اتخفى من المالك
  const v=cardView(s,s.state==='open'||s.state==='resume'?await bookNames():{});
  writeLast(profile.id,v); paint(v);
}
