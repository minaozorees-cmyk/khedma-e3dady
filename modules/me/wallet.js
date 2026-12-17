// (v9.549) رصيد كوبونات المخدوم في «حسابي»: المربّع + مجموعة «رصيد كوبوناتي». عرض فقط؛ الحساب كله على السيرفر.
// الكاش لكل حساب تحت 'u:<id>:coupons' (بيتمسح مع إزالة الحساب من الجهاز).
import * as db from '../../js/db.js';
import * as SY from '../../js/sync.js';
import * as D from '../../js/dates.js';
import {esc} from '../../js/consts.js';

const CK='coupons';
const KIND={gift:'🎁 هدية',trip:'🚌 خصم رحلة',paper:'📄 تسليم ورقي',manual:'✍️ إضافة من الخدمة'};
const int=(v)=>{ const x=Math.trunc(Number(v)); return Number.isFinite(x)?x:0; };

export function parse(j){
  if(!j||typeof j!=='object'||typeof j.visible!=='boolean') return null;
  if(!j.visible) return {visible:false};
  const review=j.review==='duplicate'||j.review==='negative'?j.review:'';
  if(review==='duplicate') return {visible:true,review,rows:[]};
  const rows=(Array.isArray(j.rows)?j.rows:[]).slice(0,30).map((r)=>({direction:r.direction==='in'?'in':'out',kind:String(r.kind||''),qty:int(r.qty),value_egp:r.value_egp==null?null:Number(r.value_egp),at:String(r.at||'')}));
  return {visible:true,review,balance:Math.max(0,int(j.balance)),earned:int(j.earned),added:int(j.added),redeemed:int(j.redeemed),rows};
}
export const tileText=(s)=>s.review==='duplicate'?'راجع خادمك':'رصيدك '+D.n(s.balance)+' كوبون';
const day=(t)=>{ const d=new Date(t); return isNaN(d)?'':d.toLocaleDateString('ar-EG',{day:'numeric',month:'long',year:'numeric',timeZone:'Africa/Cairo'}); };
function rowHtml(r){
  const val=r.kind==='trip'&&r.value_egp!=null?' (خصم '+D.n(r.value_egp)+' جنيه)':'';
  return '<li><span><b>'+(KIND[r.kind]||'🔖 عملية')+val+'</b><small>'+esc(day(r.at))+'</small></span><bdi dir="ltr" class="'+r.direction+'">'+(r.direction==='in'?'+':'−')+D.n(r.qty)+'</bdi></li>';
}
export function bodyHtml(s,staleAt=0){
  const old=staleAt?'<div class="warn">📴 دي آخر نسخة محفوظة ('+esc(day(staleAt))+').</div>':'';
  if(s.review==='duplicate') return old+'<div class="warn">فيه أكتر من حساب بنفس الاسم. راجع خادمك علشان يعرّفك رصيدك.</div>';
  const top='<div class="cp-bal"><b>'+D.n(s.balance)+'</b> كوبون</div>';
  const mid=s.review==='negative'?'<div class="warn">راجع خادمك.</div>':
    '<div class="cp-sum"><span>مكسوب <b>'+D.n(s.earned)+'</b></span><span>مضاف <b>'+D.n(s.added)+'</b></span><span>اتصرف <b>'+D.n(s.redeemed)+'</b></span></div>';
  const help='<p class="hint">بتكسب كوبون عن كل إصحاح بتحله أول مرة.<br>وبتبدّل الكوبونات بهدايا في المعرض أو خصم على الرحلة.</p>';
  const list=s.rows.length?'<ul class="cp-list">'+s.rows.map(rowHtml).join('')+'</ul>':'<p class="hint">مفيش عمليات لسه.</p>';
  return old+top+mid+help+list;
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
}
