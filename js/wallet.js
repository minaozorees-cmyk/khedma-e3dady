// (v9.546/v9.547/v9.548) منطق محفظة الكوبونات — نقي بلا DOM/سيرفر (قابل للاختبار بـNode). 1-أ: الأرصدة + الإعدادات. 1-ب: صرف/إضافة يدوية/سجل/إلغاء (التحقق والملخصات واستعلام السجل). 1-ج: تسوية الأسبوع + الدفعات + الأرشيف.
// الحساب الفعلي (المكسوب/الإضافات/المصروف) بيتم على السيرفر في coupon_balances()؛ هنا تنظيف الرد + بحث/فلتر/ترتيب/مجاميع/تصدير.
import {normName} from './auth.js';
import {key,parse,addDays} from './dates.js';
import {GRADES,weekRange,validRange,rangeLabel} from './coupons.js';
export const RATE_DEFAULT=15;      // جنيه لكل ١٠٠ كوبون (القيمة الافتراضية لو السيرفر ما رجّعش)
export const TRIP_BLOCK=100;       // الصرف للرحلة بمضاعفات ١٠٠
const collator=new Intl.Collator('ar');
const int=(v)=>{ const x=Math.trunc(Number(v)); return Number.isFinite(x)?x:0; };

// رد coupon_balances() → {start,startSet,rate,at,rows}. أي صف بدون مفتاح يتشال، والأرقام تتحوّل لأعداد صحيحة.
export function parseBalances(p){
  const o=p&&typeof p==='object'?p:{}, raw=Array.isArray(o.rows)?o.rows:[];
  const rows=raw.filter(r=>r&&r.key).map(r=>({
    key:String(r.key), name:String(r.name||r.key), grade:r.grade?String(r.grade):'', gender:r.gender?String(r.gender):'',   // (v9.551.5) gender اختياري (null ← '')
    archived:!!r.archived, orphan:!!r.orphan, accts:int(r.accts), grades_n:int(r.grades_n),
    earned:int(r.earned), added:int(r.added), redeemed:int(r.redeemed), balance:int(r.balance), ledger_n:int(r.ledger_n)
  }));
  const rate=Number(o.rate), start=typeof o.start==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(o.start)?o.start:'';
  return {start,startSet:!!start,visible:o.visible===true,rate:Number.isFinite(rate)&&rate>0?rate:RATE_DEFAULT,at:o.at||null,rows};
}

// تنبيهات المراجعة لصف واحد (نصوص قصيرة للعرض)
export function reviewFlags(r){
  const f=[];
  if(r.balance<0) f.push('رصيد سالب — راجع');
  if(r.grades_n>1) f.push('نفس الاسم في أكتر من صف — راجع');
  if(r.orphan) f.push('حسابه اتمسح');
  return f;
}

export const STATUS={active:'الحاليين',grad:'الخريجين',all:'الكل'};
// فلتر: q (بحث بالاسم المطبّع) + grade (''=الكل) + status
export function filterRows(rows,{q='',grade='',status='active'}={}){
  const nq=normName(q||'');
  return (rows||[]).filter(r=>{
    if(status==='active'&&r.archived) return false;
    if(status==='grad'&&!r.archived) return false;
    if(grade&&r.grade!==grade) return false;
    return !nq||normName(r.name).includes(nq);
  });
}
const rank=(g)=>{ const i=GRADES.indexOf(g); return i<0?99:i; };
export function sortRows(rows,by='balance'){
  const a=[...rows], byName=(x,y)=>collator.compare(x.name,y.name);
  if(by==='name') return a.sort(byName);
  if(by==='grade') return a.sort((x,y)=>rank(x.grade)-rank(y.grade)||byName(x,y));
  if(by==='earned') return a.sort((x,y)=>y.earned-x.earned||byName(x,y));
  return a.sort((x,y)=>y.balance-x.balance||byName(x,y));   // balance (الافتراضي)
}
export function totals(rows){
  const t={students:0,earned:0,added:0,redeemed:0,balance:0,review:0};
  for(const r of rows||[]){ t.students++; t.earned+=r.earned; t.added+=r.added; t.redeemed+=r.redeemed; t.balance+=r.balance; if(reviewFlags(r).length) t.review++; }
  return t;
}

// قيمة خصم الرحلة (للمرحلة 1-ب؛ السيرفر هو اللي بيحسبها فعلياً): qty مضاعف ١٠٠ × المعدل ÷ ١٠٠
export const validTripQty=(q)=>Number.isInteger(q)&&q>=TRIP_BLOCK&&q%TRIP_BLOCK===0;
export const tripValue=(q,rate=RATE_DEFAULT)=>validTripQty(q)?Math.round((q/TRIP_BLOCK)*Number(rate)*100)/100:0;

// تاريخ البداية: YYYY-MM-DD صحيح وماهوش في المستقبل (todayKey = تاريخ اليوم المحلي)
export const validStart=(s,todayKey)=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&key(parse(s))===s&&s<=todayKey;
export const validRate=(v)=>{ const x=Number(v); return Number.isFinite(x)&&x>0&&x<=10000; };

// صفوف إكسيل الأرصدة: [الاسم | الصف | الحالة | مكسوب | مضاف | مصروف | الرصيد] + إجمالي
export function sheetRows(rows,meta={}){
  const title=`أرصدة الكوبونات${meta.start?` — من ${meta.start}`:' — (تاريخ البداية غير محدد)'}`;
  const out=[[title],[],['الاسم','الصف','الحالة','المكسوب','المضاف','المصروف','الرصيد']];
  for(const r of rows) out.push([r.name,r.grade||'—',r.archived?'خريج':'حالي',r.earned,r.added,r.redeemed,r.balance]);
  const t=totals(rows), styles={title:[0],head:[2],total:[out.length]};
  out.push(['الإجمالي','','',t.earned,t.added,t.redeemed,t.balance]);
  return {rows:out,styles};
}

const OP_ERRS=[
  ['start_required','حدّد تاريخ بداية الرصيد من «إعدادات» الأول.'],
  ['insufficient','الرصيد مش كفاية للكمية دي. حدّث الأرصدة وجرّب تاني.'],
  ['bad_trip_qty','خصم الرحلة بمضاعفات ١٠٠ فقط.'],
  ['bad_kind','نوع العملية غير مسموح.'],
  ['bad_qty','الكمية غير صحيحة.'],
  ['reason_required','السبب إجباري.'],
  ['bad_reason','السبب طويل (أقصاه ٥٠٠ حرف).'],
  ['would_go_negative','مينفعش تلغي الإضافة دي: المخدوم صرف منها ورصيده هيبقى سالب.'],
  ['already_voided','العملية دي ملغية قبل كده.'],
  ['not_found','العملية مش موجودة.'],
  ['unknown_student','المخدوم مش موجود.'],
  ['overlap','فيه تسوية غير ملغية متداخلة مع الفترة دي. لو متأكد إنك عايز تسوّي تاني، علّم «أعرف إن فيه تسوية متداخلة».'],
  ['nothing_to_settle','مفيش حاجة تتسوّى في الفترة دي (مفيش كوبونات أو الرصيد صفر أو الكل مستبعد).'],
  ['period_before_start','الفترة كلها قبل تاريخ بداية الرصيد أو في المستقبل، فمفيش حاجة تتسوّى.'],
  ['bad_period','الفترة غير صحيحة (من لازم يكون قبل إلى، وأقصاها ٤٠٠ يوم).'],
  ['not_graduate','المخدوم ده لسه له حساب نشط، والمسح للخريجين المؤرشفين (أو اللي حسابهم اتمسح) بس.'],
  ['nothing_to_purge','مفيش سجل للمسح عند المخدوم ده.'],
  ['nothing_to_issue','مفيش حاجة تتصدر: كل المخدومين المختارين رصيدهم أقل من مربع أو مستبعدين.'],
  ['bad_keys','اختيار المخدومين غير صحيح (من ١ لـ ٤٠٠ مخدوم).'],
  ['bad_sq','قيمة المربع غير صحيحة.']];
// رسالة خطأ مفهومة من رد PostgREST (status + body.code/message)
export function errText(status,body){
  const code=(body&&body.code)||'', msg=String((body&&(body.message||body.hint))||'');
  for(const [c,t] of OP_ERRS) if(msg.includes(c)) return t;
  if(/confirm_required/.test(msg)) return 'التاريخ متحدد قبل كده — أكّد التغيير.';
  if(/future_date/.test(msg)) return 'تاريخ البداية ما ينفعش يكون في المستقبل.';
  if(/bad_date|bad_rate/.test(msg)) return 'القيمة المدخلة غير صحيحة.';
  if(code==='42501'||/not_owner/.test(msg)) return 'العملية دي للمالك فقط.';
  if(status===401||status===403) return 'الجلسة انتهت أو غير مصرّح. سجّل الدخول من جديد.';
  if(status===404||code==='PGRST202'||code==='42883'||code==='42P01'||code==='PGRST205') return 'ملف الـSQL الخاص بالمحفظة (supabase/coupon_wallet.sql) لسه ما اتشغّلش في Supabase.';
  const det=msg.replace(/\s+/g,' ').trim().slice(0,140);   // (v9.551.1) سبب السيرفر المختصر عشان التشخيص من لقطة الشاشة
  return status?'تعذّر التنفيذ (رمز '+status+')'+(det?' — '+det:'')+'.':'مفيش اتصال بالنت.';
}

// ===================== 1-ب: الصرف والإضافة اليدوية والسجل =====================
export const KINDS={gift:'🎁 هدية',trip:'🚌 خصم رحلة',manual:'✍️ إضافة يدوية',paper:'📄 تسليم ورقي',fair:'🎁 كوبون معرض'};
export const kindLabel=(k)=>KINDS[k]||('🔖 '+String(k||'—'));
export const MAX_QTY=1000000, MAX_REASON=500;
export const parseQty=(v)=>{ const t=String(v??'').trim(); return /^\d{1,7}$/.test(t)?Number(t):NaN; };
export const cleanReason=(v)=>String(v??'').replace(/\s+/g,' ').trim();

// المخدوم في البحث/الاختيار (كل الصفوف بما فيها الخريجين)، أقصى limit نتيجة
export function matchStudents(rows,q,limit=8){
  const nq=normName(q||''); if(!nq) return [];
  const hits=(rows||[]).filter(r=>normName(r.name).includes(nq));
  hits.sort((a,b)=>(normName(a.name).startsWith(nq)?0:1)-(normName(b.name).startsWith(nq)?0:1)||collator.compare(a.name,b.name));
  return hits.slice(0,limit);
}
// فحص الصرف قبل شاشة التأكيد (السيرفر بيفحص تاني). يرجّع {ok,err,qty,reason}
export function redeemCheck({balance,qty,kind,reason,startSet=true}){
  const q=typeof qty==='number'?qty:parseQty(qty), r=cleanReason(reason);
  if(!startSet) return {ok:false,err:'حدّد تاريخ بداية الرصيد من «إعدادات» الأول.'};
  if(kind!=='gift'&&kind!=='trip') return {ok:false,err:'اختر نوع الصرف (هدية أو خصم رحلة).'};
  if(!Number.isInteger(q)||q<=0) return {ok:false,err:'اكتب كمية صحيحة (رقم أكبر من صفر).'};
  if(q>MAX_QTY) return {ok:false,err:'الكمية كبيرة جداً.'};
  if(kind==='trip'&&!validTripQty(q)) return {ok:false,err:'خصم الرحلة بمضاعفات ١٠٠ فقط (١٠٠، ٢٠٠، ٣٠٠…).'};
  if(q>balance) return {ok:false,err:`الرصيد (${balance}) أقل من الكمية (${q}).`};
  if(r.length>MAX_REASON) return {ok:false,err:'الملاحظة طويلة (أقصاها ٥٠٠ حرف).'};
  return {ok:true,err:'',qty:q,reason:r};
}
// فحص الإضافة اليدوية: السبب إجباري
export function addCheck({qty,reason,startSet=true}){
  const q=typeof qty==='number'?qty:parseQty(qty), r=cleanReason(reason);
  if(!startSet) return {ok:false,err:'حدّد تاريخ بداية الرصيد من «إعدادات» الأول.'};
  if(!Number.isInteger(q)||q<=0) return {ok:false,err:'اكتب كمية صحيحة (رقم أكبر من صفر).'};
  if(q>MAX_QTY) return {ok:false,err:'الكمية كبيرة جداً.'};
  if(!r) return {ok:false,err:'السبب إجباري للإضافة اليدوية.'};
  if(r.length>MAX_REASON) return {ok:false,err:'السبب طويل (أقصاه ٥٠٠ حرف).'};
  return {ok:true,err:'',qty:q,reason:r};
}
// أسطر ملخص شاشة التأكيد
export function redeemSummary({name,grade,qty,kind,reason,balance,rate=RATE_DEFAULT}){
  const L=[`صرف ${qty} كوبون (${kindLabel(kind)}) من ${name}${grade?' — '+grade:''}`];
  if(kind==='trip') L.push(`قيمة الخصم: ${tripValue(qty,rate)} جنيه`);
  L.push(`الرصيد: ${balance} ← ${balance-qty}`);
  if(reason) L.push(`الملاحظة: ${reason}`);
  return L;
}
export function addSummary({name,grade,qty,reason,balance}){
  return [`إضافة ${qty} كوبون (${kindLabel('manual')}) لـ ${name}${grade?' — '+grade:''}`,`الرصيد: ${balance} ← ${balance+qty}`,`السبب: ${reason}`];
}
// إلغاء إضافة هيخلّي الرصيد سالب؟ (تنبيه مسبق في الواجهة؛ السيرفر هو الحَكَم)
export const voidBlocked=(entry,balance)=>!!entry&&!entry.voided_at&&entry.direction==='in'&&balance-entry.qty<0;

// تنظيف صفوف السجل
export function parseLedger(rows){
  return (Array.isArray(rows)?rows:[]).filter(r=>r&&r.id).map(r=>({
    id:String(r.id), student_key:String(r.student_key||''), student_name:String(r.student_name||'—'), grade:r.grade?String(r.grade):'',
    direction:r.direction==='out'?'out':'in', kind:String(r.kind||''), qty:int(r.qty),
    value_egp:r.value_egp==null?null:Number(r.value_egp), batch_id:r.batch_id||null, period_from:r.period_from||null, period_to:r.period_to||null,
    reason:r.reason?String(r.reason):'', created_at:r.created_at||null, voided_at:r.voided_at||null, void_reason:r.void_reason?String(r.void_reason):''
  }));
}
export const LEDGER_PAGE=50;
const validDate=(s)=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&key(parse(s))===s;
// مسار REST لقراءة السجل (RLS للمالك). status: all | active (غير الملغية) | voided. بيطلب limit+1 عشان نعرف فيه صفحة تانية
export function ledgerPath({key:k='',kind='',dir='',status='all',from='',to='',offset=0,limit=LEDGER_PAGE}={}){
  const q=['select=id,student_key,student_name,grade,direction,kind,qty,value_egp,batch_id,period_from,period_to,reason,created_at,voided_at,void_reason','order=created_at.desc,id.desc'];
  if(k) q.push('student_key=eq.'+encodeURIComponent(k));
  if(kind&&/^[a-z_]{1,40}$/.test(kind)) q.push('kind=eq.'+kind);
  if(dir==='in'||dir==='out') q.push('direction=eq.'+dir);
  if(status==='active') q.push('voided_at=is.null'); else if(status==='voided') q.push('voided_at=not.is.null');
  if(validDate(from)) q.push('created_at=gte.'+encodeURIComponent(parse(from).toISOString()));
  if(validDate(to)) q.push('created_at=lt.'+encodeURIComponent(parse(addDays(to,1)).toISOString()));
  q.push('limit='+(Math.max(1,int(limit))+1),'offset='+Math.max(0,int(offset)));
  return '/rest/v1/coupon_ledger?'+q.join('&');
}

// ===================== 1-ج: تسوية الأسبوع + الدفعات + الأرشيف =====================
// الفترة: prev (الأسبوع اللي فات أحد→سبت، الافتراضي) | cur (الأسبوع الحالي) | custom (من/إلى). بترجّع [من,إلى] أو null لو التاريخ غلط
export function periodFor(mode,todayKey,from='',to=''){
  if(mode==='cur') return weekRange(todayKey,'cur');
  if(mode==='custom') return validRange(from,to)?[from,to]:null;
  return weekRange(todayKey,'prev');
}
export const validPeriod=(from,to)=>validRange(from,to)&&Math.round((parse(to)-parse(from))/864e5)<=400;
// رد preview_settlement → بيانات نضيفة. أي صف بدون مفتاح يتشال.
export function parsePreview(j){
  const o=j&&typeof j==='object'?j:{};
  const rows=(Array.isArray(o.rows)?o.rows:[]).filter(r=>r&&r.key).map(r=>({
    key:String(r.key), name:String(r.name||r.key), grade:r.grade?String(r.grade):'', gender:r.gender?String(r.gender):'',   // (v9.551.5) gender اختياري (null ← '') archived:!!r.archived,
    count:int(r.count), balance:int(r.balance), qty:int(r.qty), capped:!!r.capped
  }));
  const overlaps=(Array.isArray(o.overlaps)?o.overlaps:[]).filter(b=>b&&b.batch_id).map(b=>({
    batch_id:String(b.batch_id), from:b.from||'', to:b.to||'', students:int(b.students), total:int(b.total), created_at:b.created_at||null}));
  return {from:o.from||'',to:o.to||'',clamped:!!o.clamped,start:o.start||'',rows,overlaps};
}
// المحدّدين للتسوية: كمية > صفر ومش مستبعدين (excluded = Set من المفاتيح)
export const selectedRows=(rows,excluded)=>(rows||[]).filter(r=>r.qty>0&&!(excluded&&excluded.has(r.key)));
export function previewTotals(rows,excluded){
  const sel=selectedRows(rows,excluded);
  return {students:sel.length,total:sel.reduce((a,r)=>a+r.qty,0),capped:sel.filter(r=>r.capped).length,zero:(rows||[]).filter(r=>r.qty<=0).length,all:(rows||[]).length};
}
export const settleSummary=({from,to,students,total})=>`تسوية ${students} مخدوم، إجمالي ${total} كوبون، الفترة ${rangeLabel(from,to)}`;
// دفعات التسوية (coupon_batches)
export function parseBatches(j){
  return (Array.isArray(j)?j:[]).filter(b=>b&&b.batch_id).map(b=>({
    batch_id:String(b.batch_id), kind:String(b.kind||'paper'), from:b.from||'', to:b.to||'', created_at:b.created_at||null,
    students:int(b.students), total:int(b.total), active_students:int(b.active_students), active_total:int(b.active_total)}));
}
export const batchStatus=(b)=>b.active_students===0?'voided':b.active_students<b.students?'partial':'active';

// الأرشيف: الخريجين (كل حساباتهم مؤرشفة) + اللي حسابهم اتمسح وفضل له سجل
export function archiveRows(rows,q=''){
  const nq=normName(q||'');
  return (rows||[]).filter(r=>(r.archived||r.orphan)&&(!nq||normName(r.name).includes(nq))).sort((a,b)=>collator.compare(a.name,b.name));
}
export const canPurge=(r)=>!!r&&(r.archived||r.orphan)&&r.ledger_n>0;
// تأكيد المسح بكتابة الاسم (بيتجاهل الهمزات والمسافات الزايدة)
export const purgeNameOk=(typed,name)=>{ const a=normName(typed||''); return !!a&&a===normName(name||''); };
const dt=(t)=>{ if(!t) return ''; const d=new Date(t); return Number.isNaN(d.getTime())?'':`${key(d)} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`; };
// ملف Excel لخريج واحد: ملخص + كل عملياته (بما فيها الملغية)
export function archiveSheet(r,ledger){
  const out=[[`محفظة كوبونات — ${r.name}`],[]];
  out.push(['الاسم',r.name],['الصف',r.grade||'—'],['الحالة',r.orphan?'حسابه اتمسح':'خريج'],['المكسوب',r.earned],['المضاف',r.added],['المصروف',r.redeemed],['الرصيد',r.balance],[]);
  const head=out.length; out.push(['التاريخ','النوع','الاتجاه','الكمية','القيمة (جنيه)','السبب/الملاحظة','الحالة','سبب الإلغاء','دفعة']);
  for(const e of ledger||[]) out.push([dt(e.created_at),kindLabel(e.kind),e.direction==='in'?'إضافة':'صرف',e.qty,e.value_egp==null?'':e.value_egp,e.reason||'',e.voided_at?'ملغية '+dt(e.voided_at):'فعّالة',e.void_reason||'',e.batch_id?'نعم':'']);
  return {rows:out,styles:{title:[0],head:[head]}};
}
