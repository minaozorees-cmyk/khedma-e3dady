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

// (v9.579) صور الهدايا المرفوعة من المالك
export const okImage=(u)=>typeof u==='string'&&/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(u);
export const photoHtml=(u)=>`<img class="gl-photo" src="${u}" alt="" draggable="false" style="width:100%;height:100%;object-fit:cover;border-radius:999px">`;
const giftArt=(g,goals,size)=>goals.useImg!==false&&okImage(goals.images?.[g.id])?photoHtml(goals.images[g.id]):iconHtml(g.icon,goals.useImg,size);
async function fetchImages(){
  try{ const r=await fetch(BASE+'/rest/v1/rpc/get_goal_images',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout?.(6000)}); return r.ok?await r.json():{}; }catch(e){ return {}; }
}
// أي صورة ← مربع صغير (webp، أو png/jpeg لو الجهاز ما بيدعمش)
export async function shrinkImage(file){
  const url=URL.createObjectURL(file);
  try{
    const im=new Image(); im.src=url; await im.decode();
    for(const [size,type] of [[256,'image/webp'],[192,'image/png'],[192,'image/jpeg']]){
      const c=document.createElement('canvas'); c.width=c.height=size; const x=c.getContext('2d');
      if(type==='image/jpeg'){ x.fillStyle='#0F172A'; x.fillRect(0,0,size,size); }
      const k=size/Math.max(im.naturalWidth,im.naturalHeight), w=im.naturalWidth*k, h=im.naturalHeight*k;
      x.drawImage(im,(size-w)/2,(size-h)/2,w,h);
      const out=c.toDataURL(type,.85);
      if(out.startsWith('data:'+type)&&out.length<=120000) return out;
    }
    throw new Error('big');
  }finally{ URL.revokeObjectURL(url); }
}

// (v9.581) طلبات الهدايا
export const latestRequest=(list,id)=>(list||[]).find(r=>r.gift_id===id)||null;
export const reqLabel=(r)=>!r?'':r.status==='pending'?'⏳ في انتظار الرد':r.status==='approved'?'✅ اتوافق عليها، مستنية التسليم':'';
const REQ_ERR={insufficient:'رصيدك مش كفاية.',sold_out:'الكمية خلصت.',review:'حسابك محتاج مراجعة من خادمك.'};
export async function studentRpc(fn,body){
  const tk=await SY.studentToken(); if(!tk) throw new Error('auth');
  const r=await fetch(BASE+'/rest/v1/rpc/'+fn,{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+tk,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const t=await r.text(); if(!r.ok) throw new Error((t&&JSON.parse(t).message)||'net');
  return t?JSON.parse(t):null;
}
const myRequests=(pid)=>studentRpc('get_my_gift_requests',{p_profile:pid}).catch(()=>null);   // null = السيرفر مش جاهز ← واتساب بس

export function reqRowsHtml(list){
  if(!list) return '<div class="card2"><p class="hint">شغّل supabase/gift_requests.sql الأول، أو اتأكد من النت.</p></div>';
  const st={pending:'⏳ معلّق',approved:'✅ موافق عليه',delivered:'🎁 اتسلّم',rejected:'✖ مرفوض'};
  return `<div class="card2"><b>📨 طلبات الهدايا</b>${list.map(q=>`<div class="gr-row" style="border-top:1px solid var(--bg-3);padding:8px 0"><b>${esc(q.student_name)}</b> · ${esc(q.grade||'')}<br>
    <small>${esc(q.gift_title)} · ${en(q.coupons)} كوبون · ${esc(new Date(q.created_at).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'}))}</small><br><small>${st[q.status]||''}${q.status==='pending'?` · رصيده ${en(q.balance)} ${q.balance>=q.coupons?'✅ يكفي':'⚠️ لا يكفي'}`:''}${q.reject_reason?' · '+esc(q.reject_reason):''}</small>
    ${q.status==='pending'?`<div><button class="btn" data-a="grOk" data-id="${esc(q.id)}">موافقة</button></div><input maxlength="300" placeholder="سبب الرفض"><button class="x" data-a="grNo" data-id="${esc(q.id)}">رفض الطلب</button>`:q.status==='approved'?`<div><button class="btn sec" data-a="grDone" data-id="${esc(q.id)}">تم التسليم</button></div>`:''}</div>`).join('')||'<p class="hint">مفيش طلبات.</p>'}</div>`;
}

// (v9.583) المهمات بالجولات
const RN={chapters:['📖','إصحاحات متتالية'],score:['💯','درجة كاملة'],book:['🏁','إنهاء أسفار']};
export function roundsHtml(list){
  return (list||[]).filter(r=>RN[r.mission]).map(r=>{ const h=Math.min(r.have,r.need);
    return `<div class="gl-rd"><b>${RN[r.mission][0]} ${RN[r.mission][1]}: ${en(r.need)}</b><small>جولة ${en(r.round)} · 🪙 ${en(r.coupons)} كوبون</small><span class="gl-prog"><i style="width:${Math.round(h/r.need*100)}%"></i></span><small>${h>=r.need?'⏳ في انتظار الاعتماد':`${en(h)} من ${en(r.need)}`}</small></div>`; }).join('');
}
export function ownerRoundsHtml(d){
  if(!d) return '<p class="hint">للجولات المتضاعفة شغّل supabase/mission_rounds.sql.</p>';
  const fields=[['base','البداية',3],['factor','المضاعف',2],['max','الحد الأقصى',24],['coupons','الكوبونات',10]];
  const forms=Object.entries(RN).map(([k,[ic,name]])=>{ const c=d.cfg[k]||{};
    return `<div class="rd-form" data-m="${k}" style="border-top:1px solid var(--bg-3);padding:8px 0"><b>${ic} ${name}</b><br><label><input type="checkbox" name="active"${c.active?' checked':''}> شغّالة</label>
      ${fields.map(([n,l,def])=>`<label style="display:inline-block;width:45%">${l}<input type="number" min="1" name="${n}" value="${esc(c[n]??def)}"></label>`).join(' ')}<button class="btn" data-a="rdSave">حفظ</button></div>`; }).join('');
  const ready=d.ready.map((r,i)=>`<div style="border-top:1px solid var(--bg-3);padding:8px 0"><b>${esc(r.name)}</b> · ${esc(r.grade||'')}${r.dup?' ⚠️ اسم مكرر':''}<br><small>${RN[r.mission][1]} · جولة ${en(r.round)} · ${en(r.have)} من ${en(r.need)} · ${en(r.coupons)} كوبون</small><br><button class="btn" data-a="rdOk" data-i="${i}">اعتماد</button> <button class="x" data-a="rdNo" data-i="${i}">رفض</button></div>`).join('');
  return `<b>🔁 المهمات المتضاعفة</b>${forms}<b>في انتظار اعتمادك (${en(d.ready.length)})</b>${ready||'<p class="hint">مفيش.</p>'}`;
}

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
// (v9.577) شكل «مسارك الخاص نحو الجوائز»: المحطة i من تحت لفوق، والمسار يطول بعدد الهدايا
const STEP=132;
export function journeyLayout(n){
  const H=n*STEP+58, pts=[{x:180,y:H-12}];
  for(let i=0;i<n;i++) pts.push({x:i===n-1?180:i%2?70:290,y:H-90-i*STEP-(i===n-1?60:0)});
  const d=pts.slice(1).reduce((d,p,i)=>{ const q=pts[i], m=(p.y+q.y)/2; return d+` C ${q.x} ${m}, ${p.x} ${m}, ${p.x} ${p.y}`; },`M ${pts[0].x} ${pts[0].y}`);
  return {H,pts:pts.slice(1),d};
}
// نسبة إضاءة المسار (0..1): كل وصلة = هدية
export function pathRatio(gifts,balance){
  let prev=0;
  for(let i=0;i<gifts.length;i++){
    const c=gifts[i].coupons;
    if(balance<c) return (i+Math.max(0,balance-prev)/(c-prev||1))/gifts.length;
    prev=c;
  }
  return gifts.length?1:0;
}
function stationHtml(g,status,balance,goals,p,top){
  const sub=reqLabel(latestRequest(goals.requests,g.id))||(status==='done'?'اضغط لطلبها':status==='soldout'?'كلم خادمك لما يتوفر منها':'فاضلك '+en(remaining(g,balance))+' كوبون');
  const side=top?'top':p.x>180?'r':'l';
  return `<button type="button" class="gl-st gl-${status} gl-${side}" data-gid="${esc(g.id)}" style="top:${p.y-32}px"><span class="gl-node"><span class="gl-ic">${giftArt(g,goals)}</span><em>${esc(en(g.coupons))} كوبون</em></span><span class="gl-tx">${tagHtml(status)}<b>${esc(g.title)}</b><small>${esc(sub)}</small><span class="gl-prog"><i style="width:${Math.min(100,Math.round(balance/g.coupons*100))}%"></i></span><small class="gl-num">${esc(en(Math.min(balance,g.coupons)))} من ${esc(en(g.coupons))}</small></span></button>`;
}

export function overlayHtml(goals,balance){
  const gifts=goals.gifts, n=gifts.length, nextId=nextGoalId(gifts,balance), next=gifts.find(x=>x.id===nextId);
  const max=n?gifts[n-1].coupons:1, pct=n?Math.min(100,Math.round(balance/max*100)):0, got=gifts.filter(g=>balance>=g.coupons).length;
  const L=journeyLayout(n), off=1000-Math.round(pathRatio(gifts,balance)*1000);
  const path=(c,extra='')=>`<path class="${c}" d="${L.d}" ${extra}/>`, lit=`pathLength="1000" stroke-dasharray="1000" stroke-dashoffset="${off}"`;
  const track=n?`<div class="gl-track" style="height:${L.H}px"><svg viewBox="0 0 360 ${L.H}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="glGrad" gradientUnits="userSpaceOnUse" x1="0" y1="${L.H}" x2="0" y2="0"><stop offset="0" stop-color="#00F0FF"/><stop offset=".35" stop-color="#FFD700"/><stop offset=".65" stop-color="#A855F7"/><stop offset="1" stop-color="#FF007F"/></linearGradient></defs>${path('gl-dim')}${path('gl-flow')}${off<1000?path('gl-lit',lit)+path('gl-core',lit):''}</svg>${gifts.map((g,i)=>stationHtml(g,statusOf(g,balance,nextId),balance,goals,L.pts[i],i===n-1)).join('')}</div>`
    :'<div class="gl-track"><p class="gl-empty">لسه ماحددش خادمك هدايا على الخط ده.</p></div>';
  const line=next?`باقي ${en(remaining(next,balance))} كوبون لـ «${next.title}»`:n?(got===n?'وصلت لقمة الجوائز 👑':'الهدايا الباقية نفدت دلوقتي'):'الهدايا لسه ما اتضافتش';
  const rounds=roundsHtml(goals.rounds), on=new Set((goals.rounds||[]).map(r=>r.mission));
  const tasks=rounds+missionsHtml((goals.missions||[]).filter(m=>!on.has(m.key||m.mission)));
  return `<div class="gl-wrap" dir="rtl">
    <div class="gl-head"><button type="button" class="gl-x" aria-label="إغلاق">✕</button><b>مسارك الخاص نحو الجوائز</b><span class="gl-lvl">${n?`وصلت لـ ${got} من ${n}`:''}</span></div>
    <div class="gl-bal"><div class="gl-row"><i class="gl-bolt">⚡</i><div><small>رصيد كوبوناتك الحالي</small><b>${esc(en(balance))} كوبون</b></div></div>
      <div class="gl-row gl-between"><span>${esc(line)}</span>${next?`<span>${esc(en(balance))} من ${esc(en(next.coupons))}</span>`:''}</div>
      <div class="gl-bar"><i style="width:${pct}%"></i></div></div>
    ${track}
    ${tasks?`<section class="gl-tasks"><h2>المهام القادمة</h2>${tasks}</section>`:''}
  </div>
  <div class="gl-modal" hidden><div class="gl-card">
      <button type="button" class="gl-x gl-x2" aria-label="إغلاق">✕</button>
      <div id="glModalBody"></div>
  </div></div>`;
}

function modalBody(g,status,balance,goals,profile){
  const reqLine=`<div class="gl-req">المطلوب: ${esc(en(g.coupons))} كوبون — رصيدك: ${esc(en(balance))} كوبون</div>`;
  const rq=latestRequest(goals.requests,g.id), can=Array.isArray(goals.requests);
  const link=goals.whatsapp?waLink(goals.whatsapp,requestMsg(profile&&profile.name,profile&&profile.grade,g.title)):'';
  const wa=link?`<a class="${can?'gl-wa':'btn gl-ask'}" href="${esc(link)}" target="_blank" rel="noopener">${can?'💬 واتساب':'📲 اطلبها'}</a>`:'';
  let action='';
  if(reqLabel(rq)) action=`<p class="gl-req">${reqLabel(rq)}</p>${wa}`;
  else if(status==='done'){
    action=(can?`<button type="button" class="btn gl-ask" data-req="${esc(g.id)}">اطلبها</button>`:'')+wa||'<p class="hint">خادمك لسه ما حددش طريقة للطلب.</p>';
  }else if(status==='soldout'){
    action='<p class="hint">الكمية خلصت دلوقتي. كلم خادمك لو حابب يتوفر منها تاني.</p>';
  }else{
    action=`<button type="button" class="btn sec" disabled>فاضلك ${esc(en(remaining(g,balance)))} كوبون</button>`;
  }
  if(rq&&rq.status==='rejected') action=`<p class="hint">✖ طلبك اللي فات اترفض: ${esc(rq.reason||'')}</p>`+action;
  return `<div class="gl-micon">${giftArt(g,goals,76)}</div><h3>${esc(g.title)}</h3><div class="gl-mtag">${tagHtml(status)}</div>${reqLine}${action}`;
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
  [balance,goals.images]=await Promise.all([fetchBalance(profile.id),fetchImages()]);
  goals.requests=await myRequests(profile.id);
  goals.rounds=await studentRpc('get_my_mission_rounds',{p_profile:profile.id}).catch(()=>[]);
  css();
  goals.missions=missions;
  goals.useImg=!slot.closest('.me-noimg');   // «عرض الأيقونات المجسّمة»
  slot.innerHTML=tileHtml(goals,balance);
  const openBtn=slot.querySelector('.gl-open'); if(!openBtn) return;
  openBtn.onclick=()=>openOverlay(goals,balance,profile);
}

export function openOverlay(goals,balance,profile){
  if(document.querySelector('.gl-overlay')) return;
  const ov=document.createElement('div'); ov.className='gl-overlay'; ov.innerHTML=overlayHtml(goals,balance);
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
  (ov.querySelector('.gl-current')||ov.querySelector('.gl-track .gl-st'))?.scrollIntoView({block:'center'});   // (v9.577) يبدأ عند الهدف الحالي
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
  modal.addEventListener('click',async(e)=>{
    const rb=e.target.closest('[data-req]');
    if(rb){ rb.disabled=true;
      try{ await studentRpc('request_gift',{p_profile:profile.id,p_gift:rb.dataset.req});
        goals.requests=[{gift_id:rb.dataset.req,status:'pending'},...goals.requests];
        const sm=ov.querySelector(`.gl-st[data-gid="${CSS.escape(rb.dataset.req)}"] .gl-tx>small`); if(sm) sm.textContent=reqLabel(goals.requests[0]);
        rb.outerHTML='<p class="gl-req">⏳ في انتظار الرد</p>';
      }catch(x){ rb.disabled=false; rb.textContent=REQ_ERR[x.message]||'ما اتبعتش، اتأكد من النت وجرّب تاني'; }
      return;
    } if(e.target===modal) modal.hidden=true; });
}
