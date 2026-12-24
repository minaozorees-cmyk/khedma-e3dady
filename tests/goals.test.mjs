// (v9.564) «أهدافي» (modules/me/goals.js) — دوال نقية. تشغيل: node tests/goals.test.mjs
import assert from 'node:assert/strict';
let pass=0; const ok=(c,m)=>{ assert.ok(c,m); pass++; console.log('✓',m); };
const G=await import('../modules/me/goals.js');

// --- normalizeGift / normalizeGoals ---
ok(G.normalizeGift({title:'قلم',coupons:100,icon:'gift',stock:5})!==null,'هدية سليمة تتقبل');
ok(G.normalizeGift({title:'',coupons:100})===null,'هدية بدون اسم تتجاهل');
ok(G.normalizeGift({title:'x',coupons:0})===null,'هدية بصفر كوبون تتجاهل');
ok(G.normalizeGift({title:'x',coupons:10,icon:'nope'}).icon==='gift','أيقونة غير معروفة ترجع gift الافتراضية');
ok(G.normalizeGift({title:'x',coupons:10}).stock===null,'بدون stock = غير محدودة (null)');

const raw={active:true,whatsapp:'01012345678',gifts:[
  {id:'b',title:'تيشيرت',coupons:500},
  {id:'a',title:'قلم',coupons:100},
  {id:'c',title:'نفدت',coupons:50,stock:0},
]};
const goals=G.normalizeGoals(raw);
ok(goals.gifts.map(g=>g.id).join()==='c,a,b','الهدايا بترتيب الكوبونات تصاعدياً بغض النظر عن ترتيب المصدر');

// --- statusOf / nextGoalId ---
const nid=G.nextGoalId(goals.gifts,0);
ok(nid==='a','أرخص هدية متاحة (مش نافدة) هي الهدف الحالي حتى لو فيه أرخص منها نافدة');
ok(G.statusOf(goals.gifts.find(g=>g.id==='c'),0,nid)==='soldout','هدية نفدت كميتها = soldout حتى لو الرصيد أقل من سعرها');
ok(G.statusOf(goals.gifts.find(g=>g.id==='c'),9999,nid)==='done','لو الرصيد كافي تبقى done حتى لو نفدت (already earned)');
ok(G.statusOf(goals.gifts.find(g=>g.id==='a'),0,nid)==='current','الهدف الحالي current');
ok(G.statusOf(goals.gifts.find(g=>g.id==='b'),0,nid)==='locked','الأبعد locked');
ok(G.statusOf(goals.gifts.find(g=>g.id==='a'),100,null)==='done','وصل أو عدّى السعر = done');
ok(G.nextGoalId([],50)===null,'بدون هدايا: مفيش هدف حالي');

// --- remaining ---
ok(G.remaining({coupons:100},40)===60,'الباقي = الفرق');
ok(G.remaining({coupons:100},150)===0,'مايبقاش سالب');

// --- waLink ---
ok(G.waLink('01012345678','hi').startsWith('https://wa.me/201012345678?text='),'٠١٠… يتحول لـ201…');
ok(G.waLink('201012345678','hi').startsWith('https://wa.me/201012345678?text='),'201… يفضل زي ما هو');
ok(G.waLink('','hi')==='','رقم فاضي يرجع فاضي');
ok(G.waLink(null,'hi')==='','رقم null يرجع فاضي');

// --- (v9.565) المودال المخفي ---
const {readFileSync}=await import('node:fs');
const css=readFileSync(new URL('../css/goals.css',import.meta.url),'utf8');
if(/\.gl-modal\{[^}]*display:/.test(css)) ok(/\.gl-modal\[hidden\]\{display:none\}/.test(css),'.gl-modal له display، فلازم [hidden]{display:none}');
ok(/class="gl-modal" hidden/.test(readFileSync(new URL('../modules/me/goals.js',import.meta.url),'utf8')),'المودال يبدأ مخفي');

console.log(pass+' passed');
