// (v9.549) رصيد كوبونات المخدوم في «حسابي»: المربّع + مجموعة «رصيد كوبوناتي». عرض فقط؛ الحساب كله على السيرفر.
// الكاش لكل حساب تحت 'u:<id>:coupons' (بيتمسح مع إزالة الحساب من الجهاز).
import * as db from '../../js/db.js';
import * as SY from '../../js/sync.js';
import * as D from '../../js/dates.js';
import {esc} from '../../js/consts.js';

const CK='coupons';
const KIND={gift:'🎁 هدية',trip:'🚌 خصم رحلة',paper:'📄 تسليم ورقي',manual:'✍️ إضافة من الخدمة',fair:'🎁 كوبونات المعرض'};
const en=(v)=>Number(v).toLocaleString('en-US');
const int=(v)=>{ const x=Math.trunc(Number(v)); return Number.isFinite(x)?x:0; };

export function parse(j){
  if(!j||typeof j!=='object'||typeof j.visible!=='boolean') return null;
  if(!j.visible) return {visible:false};
  const review=j.review==='duplicate'||j.review==='negative'?j.review:'';
  if(review==='duplicate') return {visible:true,review,rows:[]};
  const rows=(Array.isArray(j.rows)?j.rows:[]).slice(0,30).map((r)=>({direction:r.direction==='in'?'in':'out',kind:String(r.kind||''),qty:int(r.qty),value_egp:r.value_egp==null?null:Number(r.value_egp),at:String(r.at||''),reason:r.reason?String(r.reason).slice(0,500):''}));   // (v9.553) السيرفر بيرجّع reason بس لو المالك ما أخفاهاش
  return {visible:true,review,balance:Math.max(0,int(j.balance)),earned:int(j.earned),added:int(j.added),redeemed:int(j.redeemed),rows};
}
export const tileText=(s)=>s.review==='duplicate'?'راجع خادمك':'رصيدك '+D.n(s.balance)+' كوبون';
const day=(t)=>{ const d=new Date(t); return isNaN(d)?'':d.toLocaleDateString('ar-EG',{day:'numeric',month:'long',year:'numeric',timeZone:'Africa/Cairo'}); };
function rowHtml(r){
  const val=r.kind==='trip'&&r.value_egp!=null?' (خصم '+D.n(r.value_egp)+' جنيه)':'';
  const why=r.reason?'<small style="opacity:1;color:#FFD98A;font-weight:700">ملاحظة: '+esc(r.reason)+'</small>':'';   // (v9.553)
  return '<li><span><b>'+(KIND[r.kind]||'🔖 عملية')+val+'</b>'+why+'<small>'+esc(day(r.at))+'</small></span><bdi dir="ltr" class="'+r.direction+'">'+(r.direction==='in'?'+':'−')+D.n(r.qty)+'</bdi></li>';
}
// (v9.549.3) كارت الرصيد: خلفية صورة + نص حقيقي فوقها، وأرقامه إنجليزية. الاسم المكرر: رسالة بدل الرقم. السالب: ٠ + «راجع خادمك» بدون المربعات.
const pill=(c,ic,l,v)=>'<div class="cp-pill '+c+'"><span class="ic">'+ic+'</span><span class="tx"><small>'+l+'</small><b>'+en(v)+'</b></span></div>';
export function cardHtml(s){
  const t='<div class="tt">رصيد كوبوناتي</div>';
  if(s.review==='duplicate') return '<div class="cp-card"><div class="col">'+t+'<div class="msg">فيه أكتر من حساب بنفس الاسم.<br>راجع خادمك</div></div></div>';
  const len=en(s.balance).length, sz=len<=5?'s5':len<=6?'s6':'s7';
  const mid='<div class="mid"><div class="num '+sz+'">'+en(s.balance)+'</div>'+(s.review?'<div class="sub">راجع خادمك</div>':'')+'</div>';
  const pills=s.review?'':'<div class="cp-pills">'+pill('r','−','منصرف',s.redeemed)+pill('y','🏆','مكسب',s.earned)+pill('g','+','مضاف',s.added)+'</div>';
  return '<div class="cp-card"><div class="col">'+t+mid+pills+'</div><div class="shine"></div></div>';
}
export function bodyHtml(s,staleAt=0){
  const old=staleAt?'<div class="warn">📴 دي آخر نسخة محفوظة ('+esc(day(staleAt))+').</div>':'';
  if(s.review==='duplicate') return old+cardHtml(s);
  const help='<p class="hint">بتكسب ١٠ كوبونات عن كل إصحاح بتحله أول مرة.<br>وبتبدّل الكوبونات بهدايا في المعرض أو خصم على الرحلة.</p>';
  const list=s.rows.length?'<ul class="cp-list">'+s.rows.map(rowHtml).join('')+'</ul>':'<p class="hint">مفيش عمليات لسه.</p>';
  return old+cardHtml(s)+help+list;
}

// slot = مكان المربّع، group = <details>، body = محتواها، icon = أيقونة المربّع. لو مخفي: المربّع يفضل «قريباً» زي ما هو.
export async function mountCoupons({profile,slot,group,body,icon=''}){
  if(!profile||!slot||!group||!body) return;
  const soon=slot.innerHTML;
  const paint=(s,staleAt)=>{
    if(!s||!s.visible){ slot.innerHTML=soon; group.hidden=true; body.innerHTML=''; return; }
    slot.innerHTML='<button type="button" class="qk q-gf" data-open="coupons">'+icon+'<b>مكافآت وهدايا</b><small>'+tileText(s)+'</small></button>';
    body.innerHTML=bodyHtml(s,staleAt); group.hidden=false;
  };
  const c=await db.getAt(profile.id,CK).catch(()=>null), cached=c&&parse(c.data);
  if(cached) paint(cached,c.at);
  const j=typeof SY.couponFetch==='function'?await SY.couponFetch(profile.id).catch(()=>null):null;
  const fresh=j===false?{visible:false}:parse(j);
  if(!fresh) return;   // أوفلاين/فشل: يفضل آخر كاش (أو «قريباً»)
  paint(fresh,0);
  await db.setAt(profile.id,CK,{at:Date.now(),data:fresh}).catch(()=>{});
  try{ dispatchEvent(new CustomEvent('lawha:coupons',{detail:{profileId:profile.id,s:fresh}})); }catch(e){}   // (v9.551.8) شارة الشريط العلوي تتحدّث
}
