// v9.573: «أهدافي» 3ب «رحلة الكنوز» — منطق نقي فقط (قابل للاختبار بـNode)، زي modules/me/goals.js بالظبط.
// بينادى من modules/owner/tools.js (تبويب «🏆 رحلة الكنوز» + مودال المعاينة). العرض الفعلي للمخدوم (#treasure في
// modules/me/index.js) مؤجّل لـ3د — صفر لمس في modules/me/index.js أو modules/me/goals.js في النسخة دي.
const int=(v)=>{ const x=Math.trunc(Number(v)); return Number.isFinite(x)?x:0; };
export const en=(v)=>Number(v).toLocaleString('en-US');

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
// حالة المحطة (للعرض المستقبلي عند المخدوم — 3د): done (اتحقق) | current (الهدف الحالي) | locked (لسه بعيد)
export function treasureStatus(item,chapters,nextId){
  if(chapters>=item.need) return 'done';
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
