// (v9.527) الشريط السفلي الثابت للمخدوم فقط: إقرأ · الأجبية · المسابقة (في النص) · الرسائل · حسابي.
// بيتبني من نفس وحدات registry.json (لو وحدة اتعطّلت هناك بتختفي من الشريط). مفيش أي منطق بيانات هنا.
const ITEMS=[
  {id:'library',icon:'📜',t:'إقرأ'},
  {id:'agpeya',icon:'🙏',t:'الأجبية'},
  {id:'books',icon:'📖',t:'المسابقة',main:true},
  {id:'messages',icon:'💬',t:'الرسائل'},
  {id:'me',icon:'👤',t:'حسابي'}
];
const ALIAS={'agpeya-read':'agpeya'};   // شاشة قراءة الأجبية تنوّر زر الأجبية
const ar=(n)=>String(n).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);
// ids: وحدات الدور الحالي المتاحة. بترجّع الأزرار اللي تظهر (فاضية لغير المخدوم).
export function plan(role,ids){ return role!=='student'?[]:ITEMS.filter(x=>ids.includes(x.id)); }
export function activeOf(curId){ return ALIAS[curId]||curId; }
export function paint(role,ids,curId,unread){
  const bar=document.getElementById('bbar'); if(!bar) return;
  const list=plan(role,ids);
  document.body.classList.toggle('is-student',list.length>0);
  if(!list.length){ bar.innerHTML=''; return; }
  const act=activeOf(curId), n=Number(unread)||0;
  bar.innerHTML=list.map(x=>`<a href="#/${x.id}" data-id="${x.id}" class="${x.main?'bb-main ':''}${x.id===act?'on':''}"${x.id===act?' aria-current="page"':''} aria-label="${x.t}"><span class="bb-i">${x.icon}</span><span class="bb-t">${x.t}</span>${x.id==='messages'&&n>0?`<span class="bb-nb">${ar(n)}</span>`:''}</a>`).join('');
}
