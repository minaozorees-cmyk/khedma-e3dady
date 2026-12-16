// (v9.546) منطق محفظة الكوبونات — نقي بلا DOM/سيرفر (قابل للاختبار بـNode). المرحلة 1-أ: الأرصدة + الإعدادات.
// الحساب الفعلي (المكسوب/الإضافات/المصروف) بيتم على السيرفر في coupon_balances()؛ هنا تنظيف الرد + بحث/فلتر/ترتيب/مجاميع/تصدير.
import {normName} from './auth.js';
import {key,parse} from './dates.js';
import {GRADES} from './coupons.js';
export const RATE_DEFAULT=15;      // جنيه لكل ١٠٠ كوبون (القيمة الافتراضية لو السيرفر ما رجّعش)
export const TRIP_BLOCK=100;       // الصرف للرحلة بمضاعفات ١٠٠
const collator=new Intl.Collator('ar');
const int=(v)=>{ const x=Math.trunc(Number(v)); return Number.isFinite(x)?x:0; };

// رد coupon_balances() → {start,startSet,rate,at,rows}. أي صف بدون مفتاح يتشال، والأرقام تتحوّل لأعداد صحيحة.
export function parseBalances(p){
  const o=p&&typeof p==='object'?p:{}, raw=Array.isArray(o.rows)?o.rows:[];
  const rows=raw.filter(r=>r&&r.key).map(r=>({
    key:String(r.key), name:String(r.name||r.key), grade:r.grade?String(r.grade):'',
    archived:!!r.archived, orphan:!!r.orphan, accts:int(r.accts), grades_n:int(r.grades_n),
    earned:int(r.earned), added:int(r.added), redeemed:int(r.redeemed), balance:int(r.balance)
  }));
  const rate=Number(o.rate), start=typeof o.start==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(o.start)?o.start:'';
  return {start,startSet:!!start,rate:Number.isFinite(rate)&&rate>0?rate:RATE_DEFAULT,at:o.at||null,rows};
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

// رسالة خطأ مفهومة من رد PostgREST (status + body.code/message)
export function errText(status,body){
  const code=(body&&body.code)||'', msg=String((body&&(body.message||body.hint))||'');
  if(/confirm_required/.test(msg)) return 'التاريخ متحدد قبل كده — أكّد التغيير.';
  if(/future_date/.test(msg)) return 'تاريخ البداية ما ينفعش يكون في المستقبل.';
  if(/bad_date|bad_rate/.test(msg)) return 'القيمة المدخلة غير صحيحة.';
  if(code==='42501'||/not_owner/.test(msg)) return 'العملية دي للمالك فقط.';
  if(status===401||status===403) return 'الجلسة انتهت أو غير مصرّح. سجّل الدخول من جديد.';
  if(status===404||code==='PGRST202'||code==='42883'||code==='42P01'||code==='PGRST205') return 'ملف الـSQL الخاص بالمحفظة (supabase/coupon_wallet.sql) لسه ما اتشغّلش في Supabase.';
  return status?'تعذّر التنفيذ (رمز '+status+').':'مفيش اتصال بالنت.';
}
