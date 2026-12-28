// (v9.564) «أهدافي»: خط هدايا حقيقي فوق رصيد الكوبونات (wallet.js) — المرحلة ١ فقط (بدون مهمات تلقائية لسه).
// قراءة عامة بالكامل (get_goals، نفس مستوى حماية votd/header_banner). الرصيد من نفس مصدر محفظة الكوبونات (SY.couponFetch).
// صفر لمس في js/coupons.js أو modules/me/wallet.js أو js/sync.js أو router.js.
// (v9.575) + استدعاء mountTreasureJourney (treasures.js) اللي بيملأ #treasure الموجود جوه كارت «رحلة الكنوز» في modules/me/index.js — مستقل تمامًا عن منطق «أهدافي» تحت.
import {SUPABASE_URL as BASE, SUPABASE_ANON_KEY as KEY} from '../../js/config.js';
import * as SY from '../../js/sync.js';
import {parse as parseWallet} from './wallet.js';
import {esc} from '../../js/consts.js';
import {fetchMissions,visibleMissions,missionsHtml} from './missions.js';   // (v9.566)
import {mountTreasureJourney} from './treasures.js';   // (v9.575) 3ج — يملأ #treasure بنفسه، مستقل عن حالة الهدايا/المهمات تحت

export const ICON_SET=['gift','star','trophy','crown','chest','laurel','target','book-journey'];
export const ICON_EMOJI={gift:'🎁',star:'⭐',trophy:'🏆',crown:'👑',chest:'🧰',laurel:'🌿',target:'🎯','book-journey':'📘'};
// (v9.572) صورة الهدية من img/me (نفس اسم الأيقونة). الإيموجي لو الصور مقفولة أو الصورة فشلت.
const IMG=new URL('../../img/me/',import.meta.url).href;
export function iconHtml(key,useImg=true,size=36){
  const k=ICON_SET.includes(key)?key:'gift';
  return useImg?`<img src="${IMG}${k}.png" data-em="${ICON_EMOJI[k]}" alt="" loading="lazy" decoding="async" draggable="false" style="width:${size}px;height:${size}px;object-fit:contain;vertical-align:middle">`:ICON_EMOJI[k];
}
export function imgFallback(el){ el.addEventListener('error',(e)=>{ const t=e.target; if(t&&t.tagName==='IMG'&&t.dataset.em) t.replaceWith(t.dataset.em); },true); }
const int=(v)=>{ const x=Math.trunc(Number(v)); return Number.isFinite(x)?x:0; };
export const en=(v)=>Number(v).toLocaleString('en-US');

// ===== منطق نقي (قابل للاختبار بـNode) =====
export function normalizeGift(g){
  if(!g||typeof g!=='object') return null;
  const title=String(g.title||'').trim(); if(!title) return null;
  const coupons=int(g.coupons); if(coupons<1) return null;
  return {id:String(g.id||''),title,icon:ICON_SET.includes(g.icon)?g.icon:'gift',coupons,stock:g.stock==null?null:Math.max(0,int(g.stock))};
}
export function normalizeGoals(j){
  if(!j||typeof j!=='object') return {active:false,whatsapp:null,gifts:[]};
  const gifts=(Array.isArray(j.gifts)?j.gifts:[]).map(normalizeGift).filter(Boolean).sort((a,b)=>a.coupons-b.coupons);
  return {active:!!j.active, whatsapp:j.whatsapp?String(j.whatsapp):null, gifts};
}
// حالة الهدية: done (اتحققت) | current (الهدف الحالي) | soldout (نفدت الكمية) | locked (لسه بعيدة)
export function statusOf(gift,balance,nextId){
  if(gift.stock===0) return balance>=gift.coupons?'done':'soldout';
  if(balance>=gift.coupons) return 'done';
  return gift.id===nextId?'current':'locked';
}
// أقرب هدية غير محققة ومتاحة (مش نافدة) — دي «الهدف الحالي»
export function nextGoalId(gifts,balance){
  const g=gifts.find(x=>x.coupons>balance && x.stock!==0);
  return g?g.id:null;
}
export const remaining=(gift,balance)=>Math.max(0,gift.coupons-balance);
// رقم واتساب مصري (بصيغ مختلفة) ← رابط wa.me. نفس منطق js/sapi.js (٢٠ دايمًا).
export function waLink(num,text){
  const digits=String(num||'').replace(/\D/g,''); if(!digits) return '';
  const local=digits.replace(/^20/,'').replace(/^0/,''); if(!local) return '';
  return 'https://wa.me/20'+local+'?text='+encodeURIComponent(text||'');
}
export const requestMsg=(name,grade,title)=>`سلام ونعمة، أنا ${name||''} (${grade||''}) وعايز أطلب هدية «${title||''}» من خط «أهدافي». 🎯`;

// ===== عرض =====
function css(){ if(document.getElementById('goals-css')) return; const l=document.createElement('link'); l.id='goals-css'; l.rel='stylesheet'; l.href=new URL('../../css/goals.css',import.meta.url).href; document.head.appendChild(l); }

async function fetchGoals(){
  if(!BASE||!KEY) return null;
  const c=new AbortController(), t=setTimeout(()=>c.abort(),6000);
  try{
    const r=await fetch(BASE+'/rest/v1/rpc/get_goals',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json'},body:'{}',signal:c.signal});
    if(!r.ok) return null;
    return normalizeGoals(await r.json());
  }catch(e){ return null; }
  finally{ clearTimeout(t); }
}
async function fetchBalance(pid){
  try{ const j=typeof SY.couponFetch==='function'?await SY.couponFetch(pid):null; const s=j===false?{visible:false}:parseWallet(j); return s&&s.visible&&!s.review?int(s.balance):0; }catch(e){ return 0; }
}

function tileHtml(goals,balance){
  const nextId=nextGoalId(goals.gifts,balance), next=goals.gifts.find(x=>x.id===nextId);
  const line=next?'🎯 هدفك: فاضلك '+en(remaining(next,balance))+' كوبون':goals.gifts.length?'🎯 وصلت لكل المحطات! 👑':goals.missions&&goals.missions.length?'🎯 مهامك مستنياك':'لسه مفيش هدايا مضافة';
  return `<p>${esc(line)}</p><button type="button" class="btn sec gl-open">🧭 افتح رحلتك</button>`;
}

export function tagHtml(status){
  return status==='done'?'<span class="gl-tag gl-done">✅ جاهزة</span>':status==='current'?'<span class="gl-tag gl-cur">🎯 هدفك الحالي</span>':status==='soldout'?'<span class="gl-tag gl-soldout">🚫 نفدت الكمية</span>':'<span class="gl-tag gl-locked">🔒 لسه بعيدة</span>';
}
function stationHtml(g,status,balance,useImg){
  const tag=tagHtml(status);
  const sub=status==='done'?'اضغط لطلبها':status==='soldout'?'كلم خادمك لما يتوفر منها':status==='current'?'فاضلك '+en(remaining(g,balance))+' كوبون':'يحتاج '+en(remaining(g,balance))+' كوبون';
  return `<button type="button" class="gl-st gl-${status}" data-gid="${esc(g.id)}"><span class="gl-ic">${iconHtml(g.icon,useImg)}</span><span class="gl-tx"><b>${esc(g.title)}</b><small>${esc(en(g.coupons))} كوبون</small>${tag}<small class="gl-sub">${esc(sub)}</small></span></button>`;
}

function overlayHtml(goals,balance,profile){
  const nextId=nextGoalId(goals.gifts,balance);
  const stations=[...goals.gifts].reverse().map(g=>stationHtml(g,statusOf(g,balance,nextId),balance,goals.useImg)).join('');
  const top=goals.gifts.length?goals.gifts[goals.gifts.length-1].coupons:1;
  const pct=Math.max(2,Math.min(100,Math.round(balance/Math.max(1,top)*100)));
  return `<div class="gl-wrap" dir="rtl">
    <div class="gl-head"><button type="button" class="gl-x" aria-label="إغلاق">✕</button><b>🎯 أهدافي</b><span></span></div>
    <div class="gl-bal"><small>رصيدك الحالي</small><b>${esc(en(balance))} كوبون</b>
      <div class="gl-bar"><i style="width:${pct}%"></i></div></div>
    ${missionsHtml(goals.missions||[])}
    <div class="gl-track">${stations||'<p class="gl-empty">لسه ماحددش خادمك هدايا على الخط ده.</p>'}</div>
  </div>
  <div class="gl-modal" hidden><div class="gl-card">
      <button type="button" class="gl-x gl-x2" aria-label="إغلاق">✕</button>
      <div id="glModalBody"></div>
  </div></div>`;
}

function modalBody(g,status,balance,goals,profile){
  const reqLine=`<div class="gl-req">المطلوب: ${esc(en(g.coupons))} كوبون — رصيدك: ${esc(en(balance))} كوبون</div>`;
  let action='';
  if(status==='done'){
    const link=goals.whatsapp?waLink(goals.whatsapp,requestMsg(profile&&profile.name,profile&&profile.grade,g.title)):'';
    action=link?`<a class="btn gl-ask" href="${esc(link)}" target="_blank" rel="noopener">📲 اطلبها</a>`:'<p class="hint">خادمك لسه ما حددش رقم واتساب لاستلام الطلبات.</p>';
  }else if(status==='soldout'){
    action='<p class="hint">الكمية خلصت دلوقتي. كلم خادمك لو حابب يتوفر منها تاني.</p>';
  }else{
    action=`<button type="button" class="btn sec" disabled>فاضلك ${esc(en(remaining(g,balance)))} كوبون</button>`;
  }
  return `<div class="gl-micon">${iconHtml(g.icon,goals.useImg,76)}</div><h3>${esc(g.title)}</h3><div class="gl-mtag">${tagHtml(status)}</div>${reqLine}${action}`;
}

export async function mountGoals({profile,slot}){
  // (v9.575) «رحلة الكنوز»: نظام مستقل عن «أهدافي» (الهدايا/المهمات) تحت — بينادى هنا بس عشان index.js
  // بيستدعي mountGoals() أصلًا، لكن ما بيوقفش ولا بيتأثر بأي return تحت. فشله بيسيب #treasure «قريباً».
  if(profile) mountTreasureJourney(profile).catch(()=>{});
  if(!profile||!slot) return;
  const def=slot.innerHTML;
  let goals=null, balance=0;
  goals=await fetchGoals();
  if(!goals||!goals.active) return;
  const missions=visibleMissions(await fetchMissions(profile.id));   // (v9.567)
  if(!goals.gifts.length&&!missions.length) return;   // أوفلاين/غير مفعّلة/بدون هدايا: يفضل «رحلة الكنوز — قريباً» زي ما هي
  balance=await fetchBalance(profile.id);
  css();
  goals.missions=missions;
  goals.useImg=!slot.closest('.me-noimg');   // «عرض الأيقونات المجسّمة»
  slot.innerHTML=tileHtml(goals,balance);
  const openBtn=slot.querySelector('.gl-open'); if(!openBtn) return;
  openBtn.onclick=()=>openOverlay(goals,balance,profile);
}

function openOverlay(goals,balance,profile){
  if(document.querySelector('.gl-overlay')) return;
  const ov=document.createElement('div'); ov.className='gl-overlay'; ov.innerHTML=overlayHtml(goals,balance,profile);
  imgFallback(ov);
  document.body.appendChild(ov);
  // (v9.565) زر الرجوع: مدخل history بنفس الرابط (بدون تغيير hash ⇒ الراوتر، وهو على hashchange، ما بيتأثرش)
  let pushed=false, closing=false;
  try{ history.pushState({...(history.state||{}),glOv:1},''); pushed=true; }catch(e){}
  const destroy=()=>{ ov.remove(); removeEventListener('popstate',destroy); removeEventListener('hashchange',destroy); removeEventListener('lawha:role',destroy); };
  addEventListener('popstate',destroy); addEventListener('hashchange',destroy); addEventListener('lawha:role',destroy);
  const close=()=>{
    if(closing) return;   // ضغطتين ورا بعض ما ينفعش يرجعوا خطوتين
    closing=true;
    if(pushed&&history.state&&history.state.glOv) history.back(); else destroy();
  };
  const modal=ov.querySelector('.gl-modal');
  ov.querySelector('.gl-head .gl-x').onclick=close;
  ov.querySelector('.gl-x2').onclick=()=>{ modal.hidden=true; };
  ov.querySelector('.gl-track').onclick=(e)=>{
    const b=e.target.closest('[data-gid]'); if(!b) return;
    const g=goals.gifts.find(x=>x.id===b.dataset.gid); if(!g) return;
    const nextId=nextGoalId(goals.gifts,balance);
    ov.querySelector('#glModalBody').innerHTML=modalBody(g,statusOf(g,balance,nextId),balance,goals,profile);
    modal.hidden=false;
  };
  modal.addEventListener('click',(e)=>{ if(e.target===modal) modal.hidden=true; });
}
