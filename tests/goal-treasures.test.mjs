// (v9.573) «رحلة الكنوز» (modules/me/treasures.js) — دوال نقية. تشغيل: node tests/goal-treasures.test.mjs
import assert from 'node:assert/strict';
let pass=0; const ok=(c,m)=>{ assert.ok(c,m); pass++; console.log('✓',m); };
const T=await import('../modules/me/treasures.js');

// --- normalizeTreasureItem / normalizeTreasures ---
ok(T.normalizeTreasureItem({title:'كنز',need:5,coupons:20,active:true})!==null,'كنز سليم يتقبل');
ok(T.normalizeTreasureItem({title:'',need:5,coupons:20})===null,'كنز بدون اسم يتجاهل');
ok(T.normalizeTreasureItem({title:'x',need:0,coupons:20})===null,'need<1 يتجاهل');
ok(T.normalizeTreasureItem({title:'x',need:5,coupons:-1})===null,'coupons سالب يتجاهل');
ok(T.normalizeTreasureItem({title:'x',need:5,coupons:0})!==null,'coupons=0 مسموح');
ok(T.normalizeTreasureItem({title:'x',need:5,coupons:0}).active===true,'active افتراضيًا true');
ok(T.normalizeTreasureItem({title:'x',need:5,coupons:0,active:false}).active===false,'active=false يتحفظ');

const raw={active:true,start:'2026-01-01',items:[
  {id:'b',title:'كنز بعيد',need:50,coupons:100},
  {id:'a',title:'كنز قريب',need:5,coupons:10},
  {id:'c',title:'كنز وسط',need:20,coupons:40},
]};
const tr=T.normalizeTreasures(raw);
ok(tr.items.map(x=>x.id).join()==='a,c,b','الكنوز بترتيب الاحتياج تصاعديًا بغض النظر عن ترتيب المصدر');
ok(T.normalizeTreasures(null).items.length===0,'normalizeTreasures(null) آمنة');
ok(T.normalizeTreasures({}).active===false,'بدون active = false');

// --- nextTreasureId / treasureStatus / remaining ---
const nid=T.nextTreasureId(tr.items,0);
ok(nid==='a','أقرب كنز هو الهدف الحالي');
ok(T.treasureStatus(tr.items.find(x=>x.id==='a'),0,nid)==='current','current');
ok(T.treasureStatus(tr.items.find(x=>x.id==='c'),0,nid)==='locked','locked');
ok(T.treasureStatus(tr.items.find(x=>x.id==='a'),10,null)==='done','وصل العدد = done حتى لو nextId=null');
ok(T.nextTreasureId([],10)===null,'بدون كنوز: مفيش هدف حالي');
ok(T.nextTreasureId(tr.items,999)===null,'كل الكنوز اتحققت: مفيش هدف تالي');
ok(T.remaining({need:20},5)===15,'الباقي = الفرق');
ok(T.remaining({need:20},25)===0,'مايبقاش سالب');

// --- achieved / totalCoupons ---
ok(T.achieved(tr.items,5).map(x=>x.id).join()==='a','٥ إصحاحات = كنز واحد بس');
ok(T.achieved(tr.items,20).map(x=>x.id).join()==='a,c','٢٠ إصحاح = كنزين');
ok(T.achieved(tr.items,999).length===3,'كل الكنوز لما العدد يفوق أكبر need');
const hidden=T.normalizeTreasures({active:true,items:[{id:'x',title:'مخفي',need:1,coupons:5,active:false}]});
ok(T.achieved(hidden.items,100).length===0,'الكنز المخفي (active=false) ما يتحسبش حتى لو العدد كافي');
ok(T.totalCoupons(T.achieved(tr.items,20))===50,'إجمالي الكوبونات = مجموع الكنوز المتحققة');
ok(T.totalCoupons([])===0,'إجمالي قائمة فاضية = صفر');

console.log(`\n${pass} اختبار نجح ✅`);
