// (v9.549.1) تبويب «عام»: كروت المخدومين + هدية/رحلة/إضافة/تراجع من الكارت (بدل «الأرصدة» و«صرف» و«إضافة»).
// (v9.546/v9.547/v9.548) 💰 محفظة الكوبونات — المالك فقط.
// 1-أ: «الأرصدة» + «إعدادات» (تاريخ البداية + معدل الرحلة). 1-ب: «صرف» + «إضافة يدوية» + «السجل» (فلاتر + إلغاء).
// 1-ج: «تسوية» الأسبوع (معاينة ← تأكيد ← تنفيذ تحت دفعة واحدة) + «الدفعات» داخل السجل (إلغاء دفعة) + «الأرشيف» (تصدير ثم مسح الخريج). المنطق في js/wallet.js، والحساب والفحص الفعلي على السيرفر (الدوال بتتحقق من الدور والرصيد).
import * as SY from '../../js/sync.js';
import {esc} from '../../js/consts.js';
import {key} from '../../js/dates.js';
import {SB} from '../../js/sapi.js';
import * as W from '../../js/wallet.js';
import {GRADES,rangeLabel} from '../../js/coupons.js';
import {buildXlsx} from '../../js/xlsx-lite.js';
import * as PC from '../../js/paper-coupons.js';
import {createFair} from './paper.js';   // (v9.551) كوبونات المعرض

// (v9.549.1) أرقام المحفظة إنجليزية
const n=(x)=>Number(x).toLocaleString('en-US');
const en=(t)=>String(t).replace(/[٠-٩]/g,(d)=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const QUICK={gift:[5,10,20,50],trip:[100,200,300,400],add:[5,10,20,50]};
// (v9.553) شرائح أسباب جاهزة: بتملا حقل السبب/الملاحظة بس (مش أنواع جديدة)، وتقدر تعدّل النص بعدها
const REASONS={
  add:['تعويض','مكافأة','مواظبة','نشاط خدمي','كوبونات ورقية','تصحيح رصيد','حفظ/تسميع','مناسبة','فوز مسابقة'],
  gift:['هدية معرض','كتاب مقدس','ميدالية/تذكار','أدوات مدرسية','حلوى','ملابس','استبدال هدية'],
  trip:['رحلة الكنيسة','رحلة الصيف','رحلة العائلة','مؤتمر','خصم عام']};
const STRIP='display:flex;flex-wrap:nowrap;gap:8px;overflow-x:auto;padding:4px 2px 8px;-webkit-overflow-scrolling:touch;scrollbar-width:thin';
const TITLE={gift:'🎁 هدية',trip:'🚌 خصم رحلة',add:'➕ إضافة كوبونات',undo:'↩️ تراجع عن عملية'};
const LIMIT=300;   // أقصى عدد صفوف أرصدة بتترسم مرة واحدة (البحث بيضيّق)
const stamp=(t)=>t?new Date(t).toLocaleString('ar-EG-u-nu-latn',{dateStyle:'medium',timeStyle:'short'}):'—';
async function call(path,opts){
  const r=await SY.staffApi(path,opts);
  let j=null; try{ j=await r.json(); }catch(e){}
  if(!r.ok){ const e=new Error('HTTP '+r.status); e.status=r.status; e.body=j; throw e; }
  return j;
}
const rpc=(name,body)=>call('/rest/v1/rpc/'+name,{method:'POST',body:body||{}});
function saveXlsx(bytes,name){
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  const a=document.createElement('a'); a.href=url; a.download=name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function downloadXlsx(rows,meta){
  const {rows:rr,styles}=W.sheetRows(rows,meta);
  saveXlsx(buildXlsx({rows:rr,styles,widths:[28,20,10,12,12,12,12],sheetName:'الأرصدة'}),`coupon_balances_${key()}.xlsx`);
}
const TABS=[['gen','📋 عام'],['stl','🧹 تسوية'],['fair','🎁 المعرض'],['led','📜 السجل'],['arc','🗄️ الأرشيف'],['set','⚙️ إعدادات']];
const WARN='display:inline;padding:1px 6px;font-size:.75rem';

export async function mount(el,{role}={}){
  if(role!=='owner'){ el.innerHTML='<div class="ph">هذه الصفحة للمالك فقط.</div>'; return; }
  if(!SY.enabled()){ el.innerHTML='<div class="ph">المزامنة غير مفعّلة (js/config.js فاضي).</div>'; return; }
  const S={tab:'gen',open:'',sh:null,data:null,busy:false,err:'',q:'',grade:'',status:'active',sort:'name',msg:'',confirm:null,
    f:{key:'',kind:'gift',qty:'',reason:'',hidden:false},          // صرف (hidden: إخفاء الملاحظة عن المخدوم — v9.553)
    g:{key:'',qty:'',reason:'',hidden:false},                      // إضافة يدوية
    pq:{f:'',g:'',l:''},                              // نص بحث المخدوم لكل منتقي
    op:null,opBusy:false,                             // عملية منتظرة التأكيد
    led:{rows:[],loaded:false,stale:true,busy:false,more:false,err:'',key:'',kind:'',dir:'',status:'all',from:'',to:'',offset:0,showBatches:false},
    vd:null,vb:null,                                  // إلغاء عملية / إلغاء دفعة جاري: {id,reason}
    st:{mode:'prev',from:'',to:'',pv:null,range:null,excluded:new Set(),force:false,busy:false},   // التسوية
    bt:{rows:[],loaded:false,busy:false,err:''},    // الدفعات
    arc:{q:'',exported:{},pg:null,typed:'',busyKey:''}};   // الأرشيف                                         // إلغاء جاري: {id,reason}
  const root=document.createElement('div'); root.className='gate'; root.style.maxWidth='720px'; el.replaceChildren(root);
  const $=(s)=>root.querySelector(s);
  const view=()=>W.sortRows(W.filterRows(S.data.rows,{q:S.q,grade:S.grade,status:S.status}),S.sort);
  const find=(k)=>k&&S.data?S.data.rows.find(r=>r.key===k):null;
  const F=createFair({rpc,getData:()=>S.data,onChanged:()=>load(),errText:(e)=>en(W.errText(e.status,e.body))});   // (v9.551) بيحتفظ بحالته بين رسمات المحفظة
  const ctxObj=(c)=>c==='f'?S.f:c==='g'?S.g:S.led;
  const msgBox=()=>S.msg?`<div class="hint" id="wmsg">${esc(S.msg)}</div>`:'<div class="hint" id="wmsg"></div>';
  const lock=()=>S.data.startSet?'':'<div class="warn">🔒 حدّد تاريخ بداية الرصيد من «إعدادات» الأول — الصرف والإضافة مقفولين لحد ما يتحدد.</div>';

  // ---------- عام: كارت لكل مخدوم (v9.549.1) ----------
  const stats=(r)=>`<div class="wg-three"><div><small>مكسوب</small><b class="e">${n(r.earned)}</b></div><div><small>مضاف</small><b class="a">${n(r.added)}</b></div><div><small>مصروف</small><b class="s">${n(r.redeemed)}</b></div></div>`;
  // (v9.551.6) صورة الولد/البنت (نفس صور «حسابي»)؛ غير محدد ← المحايد؛ لو الصورة فشلت يرجع الحرف الأول
  const AVI=new URL('../../img/me/',import.meta.url).href, AVN={boys:'avatar-boy',girls:'avatar-girl'};
  const avHtml=(r)=>{ const ini=esc(Array.from(r.name)[0]||'؟');
    return `<span class="wg-av" data-ini="${ini}"><img src="${AVI}${AVN[PC.genderOf(r.gender)]||'avatar-neutral'}.png" alt="" draggable="false" decoding="async" onerror="this.parentNode.textContent=this.parentNode.dataset.ini"></span>`; };
  function cardHtml(r){
    const open=S.open===r.key, fl=W.reviewFlags(r), ok=S.data.startSet, k=esc(r.key);
    const b=(t,c,label,on)=>`<button class="wg-act ${c}" data-a="do" data-t="${t}" data-k="${k}"${on?'':' disabled'}>${label}</button>`;
    return `<div class="wg-card${open?' open':''}${r.balance>0?'':' zero'}">
      <button class="wg-head" data-a="card" data-k="${k}" aria-expanded="${open}">${avHtml(r)}
        <span class="wg-who"><b>${esc(r.name)}</b><small>${esc(r.grade||'—')}${r.archived?' · 🎓 خريج':''}</small>${fl.length?`<small class="wg-flag">⚠️ ${esc(fl.join(' · '))}</small>`:''}</span>
        <span class="wg-bal"><b>${n(r.balance)}</b><small>كوبون</small></span><i>${open?'▲':'▼'}</i></button>
      ${open?`<div class="wg-more">${stats(r)}${r.accts>1?`<div class="hint">👯 ${n(r.accts)} حسابات</div>`:''}
        <div class="wg-acts">${b('gift','gold','🎁 هدية',ok&&r.balance>0)}${b('trip','gold','🚌 رحلة',ok&&r.balance>=100)}${b('add','add','➕ إضافة',ok)}${b('undo','undo','↩️ تراجع',r.ledger_n>0)}</div></div>`:''}</div>`;
  }
  function listHtml(){
    const rows=view(), t=W.totals(rows), shown=rows.slice(0,LIMIT);
    if(!S.data.rows.length) return '<div class="card2"><div class="hint">مفيش مخدومين لسه.</div></div>';
    let h=`<div class="card2 wg-tot"><span class="wg-bal"><b>${n(t.balance)}</b><small>إجمالي الرصيد · ${n(t.students)} مخدوم</small></span>${stats(t)}</div>`;
    if(t.review) h+=`<div class="warn">⚠️ ${n(t.review)} مخدوم محتاجين مراجعة (علامة ⚠️ تحت اسمهم).</div>`;
    if(!rows.length) return h+'<div class="card2"><div class="hint">مفيش نتائج مطابقة.</div></div>';
    h+=`<div class="wg-grid">${shown.map(cardHtml).join('')}</div>`;
    if(rows.length>shown.length) h+=`<div class="hint">معروض أول ${n(LIMIT)} من ${n(rows.length)} — استخدم البحث للتضييق.</div>`;
    return h;
  }
  function genTab(){
    const d=S.data, pill=(on,a,attr,l)=>`<button class="wg-pill${on?' on':''}" data-a="${a}" ${attr}>${l}</button>`;
    const gb=(g,l)=>pill(S.grade===g,'grade',`data-g="${esc(g)}"`,esc(l));
    const sb=(x)=>pill(S.status===x,'status',`data-s="${x}"`,W.STATUS[x]);
    const so=(x,l)=>pill(S.sort===x,'sort',`data-s="${x}"`,l);
    return `${d.startSet?`<div class="hint">الرصيد محسوب من ${esc(d.start)}.</div>`:'<div class="warn">⚠️ تاريخ بداية الرصيد لسه ما اتحددش، فالمكسوب تقديري، والصرف والإضافة مقفولين. حدّده من «إعدادات».</div>'}
      <div class="card2"><div class="fld"><label for="wq">🔎 بحث بالاسم</label><input id="wq" type="search" value="${esc(S.q)}" autocomplete="off"></div>
      <div class="wg-pills">${gb('','كل الصفوف')}${GRADES.map(g=>gb(g,g.replace(' الإعدادي',''))).join('')}</div>
      <div class="wg-pills">${sb('active')}${sb('grad')}${sb('all')}</div>
      <div class="wg-pills"><span class="hint">ترتيب:</span>${so('name','الاسم')}${so('balance','الرصيد')}${so('earned','المكسوب')}${so('grade','الصف')}</div></div>
      <div id="wl">${listHtml()}</div>
      <div class="card2"><button class="btn sec" data-a="xlsx">📤 تصدير Excel (الظاهر حالياً)</button> <button class="btn sec" data-a="tab" data-t="stl">🧹 تسوية الأسبوع</button> <button class="btn sec" data-a="tab" data-t="fair">🎁 كوبونات المعرض</button>${S.sh?'':msgBox()}</div>${sheetHtml()}`;
  }

  // ---------- لوحة العملية (من تحت) ----------
  const form=()=>S.sh.type==='add'?S.g:S.f;
  function check(){
    const r=find(S.sh.key), o=form(); if(!r) return {ok:false,err:'المخدوم مش موجود.'};
    return S.sh.type==='add'?W.addCheck({qty:o.qty,reason:o.reason,startSet:S.data.startSet}):W.redeemCheck({balance:r.balance,qty:o.qty,kind:o.kind,reason:o.reason,startSet:S.data.startSet});
  }
  function afterText(){
    const r=find(S.sh.key), o=form(), q=W.parseQty(o.qty), add=S.sh.type==='add';
    if(!r||!(q>0)) return 'اختار الكمية';
    if(!add&&q>r.balance) return `الرصيد (${n(r.balance)}) أقل من الكمية`;
    if(S.sh.type==='trip'&&!W.validTripQty(q)) return 'خصم الرحلة بمضاعفات 100 فقط';
    return `الرصيد بعد العملية: <b>${n(add?r.balance+q:r.balance-q)}</b>`+(S.sh.type==='trip'?` · الخصم <b>${n(W.tripValue(q,S.data.rate))}</b> جنيه`:'');
  }
  function undoHtml(r){
    const h=S.sh; if(h.busy) return '<div class="ph">جارٍ تحميل العمليات…</div>';
    if(h.err) return `<div class="err">${esc(h.err)}</div>`;
    if(!h.rows.length) return '<div class="hint">مفيش عمليات ينفع ترجع فيها. المكسوب من حل الإصحاحات ما بيتلغيش.</div>';
    return h.rows.map(e=>{
      let x=`<div class="wg-op"><span><b>${esc(W.kindLabel(e.kind))}</b><small>${e.direction==='in'?'+':'−'}${n(e.qty)} كوبون · ${esc(stamp(e.created_at))}</small></span><button class="wg-act undo" data-a="void" data-id="${esc(e.id)}">إلغاء</button></div>`;
      if(S.vd&&S.vd.id===e.id) x+=`${W.voidBlocked(e,r.balance)?'<div class="warn">⚠️ الرصيد الحالي أقل من الكمية دي، فالسيرفر هيرفض الإلغاء.</div>':''}<div class="fld"><label for="wv-r">سبب الإلغاء (إجباري) — الإلغاء نهائي</label><input id="wv-r" type="text" maxlength="500" value="${esc(S.vd.reason)}" autocomplete="off"></div><button class="btn" data-a="voidsubmit"${S.opBusy?' disabled':''}>تأكيد التراجع</button>`;
      return x;
    }).join('')+(h.more?'<div class="hint">دي آخر 10 عمليات. الأقدم من «السجل».</div>':'');
  }
  function sheetHtml(){
    const h=S.sh, r=h&&find(h.key); if(!r) return '';
    let body;
    if(h.type==='undo') body=undoHtml(r);
    else{
      const o=form(), add=h.type==='add';
      body=`<div class="wg-quick">${QUICK[h.type].map(v=>`<button class="wg-pill${W.parseQty(o.qty)===v?' on':''}" data-a="chip" data-v="${v}"${!add&&v>r.balance?' disabled':''}>${v}</button>`).join('')}</div>
        <div class="fld"><label for="sh-q">أو اكتب الكمية</label><input id="sh-q" type="number" inputmode="numeric" min="1" step="${h.type==='trip'?100:1}" value="${esc(o.qty)}"></div>
        <div class="fld"><label>أسباب جاهزة <small>(اضغط لتعبئة الحقل)</small></label><div style="${STRIP}">${REASONS[h.type].map((x,i)=>`<button class="wg-pill${W.cleanReason(o.reason)===x?' on':''}" style="flex:0 0 auto;white-space:nowrap" data-a="rsn" data-i="${i}">${esc(x)}</button>`).join('')}</div></div>
        <div class="fld"><label for="sh-r">${add?'سبب الإضافة (إجباري)':h.type==='gift'?'اسم الهدية (اختياري)':'ملاحظة (اختياري)'}</label><input id="sh-r" type="text" maxlength="500" value="${esc(o.reason)}" autocomplete="off"></div>
        <label class="chk"><input type="checkbox" id="sh-h"${o.hidden?' checked':''}> 🙈 إخفاء الملاحظة عن المخدوم</label>
        <div class="wg-after" id="sh-after">${afterText()}</div>
        <button class="btn" data-a="shok"${S.opBusy?' disabled':''}>${add?'✅ تأكيد الإضافة':'✅ تأكيد الصرف'}</button>`;
    }
    return `<div class="wg-back" data-a="shclose"></div><div class="wg-sheet" role="dialog" aria-modal="true"><div class="wg-top"><span><b>${TITLE[h.type]}</b><small>${esc(r.name)} · رصيده ${n(r.balance)}</small></span><button class="wg-pill" data-a="shclose" aria-label="إغلاق">✖</button></div>${body}${msgBox()}</div>`;
  }
  async function openSheet(type,k){
    const r=find(k); if(!r||!TITLE[type]) return;
    S.msg=''; S.vd=null; const h=S.sh={type,key:k,rows:[],busy:type==='undo',err:'',more:false};
    if(type==='add') S.g={key:k,qty:'',reason:'',hidden:false}; else if(type!=='undo') S.f={key:k,kind:type,qty:'',reason:'',hidden:false};
    paint(); if(type!=='undo') return;
    try{ const rows=W.parseLedger(await call(W.ledgerPath({key:k,status:'active',limit:10}))); h.more=rows.length>10; h.rows=rows.slice(0,10); }
    catch(e){ h.err=en(W.errText(e.status,e.body)); }
    h.busy=false; if(S.sh===h) paint();
  }

  // ---------- منتقي المخدوم (مشترك: صرف / إضافة / فلتر السجل) ----------
  function pickList(c){
    const q=S.pq[c]; if(!q.trim()) return '';
    const m=W.matchStudents(S.data.rows,q,8); if(!m.length) return '<div class="hint">مفيش مخدوم بالاسم ده.</div>';
    return m.map(r=>`<button class="btn sec" style="${SB};display:block;width:100%;text-align:right;margin:4px 0" data-a="pick" data-c="${c}" data-k="${esc(r.key)}">👤 ${esc(r.name)} · ${esc(r.grade||'—')} · رصيد <b>${n(r.balance)}</b></button>`).join('');
  }
  function picker(c){
    const o=ctxObj(c), sel=find(o.key);
    if(sel) return `<div class="row"><span>👤 <b>${esc(sel.name)}</b> <span class="hint" style="display:inline">${esc(sel.grade||'—')}${sel.archived?' · 🎓 خريج':''}</span></span><button class="btn sec" style="${SB}" data-a="unpick" data-c="${c}">✖ تغيير</button></div>`;
    return `<div class="fld"><label for="wp-${c}">🔎 ابحث باسم المخدوم</label><input id="wp-${c}" type="search" value="${esc(S.pq[c])}" autocomplete="off"></div><div id="wpl-${c}">${pickList(c)}</div>`;
  }
  function confirmBox(){
    const op=S.op, T=['🧹 تأكيد التسوية','التسوية بتسجّل صرف «📄 تسليم ورقي» لكل مخدوم تحت دفعة واحدة. تقدر تلغي الدفعة كلها من «السجل ← 📦 الدفعات».','✅ تنفيذ التسوية'];
    return `<div class="card2"><b>${T[0]}</b>${op.lines.map(l=>`<div class="row"><span>${esc(l)}</span></div>`).join('')}
      <div class="warn">${T[1]}</div>
      <div style="display:flex;gap:8px;margin-top:8px"><button class="btn" data-a="doop"${S.opBusy?' disabled':''}>${T[2]}</button><button class="btn sec" data-a="cancelop"${S.opBusy?' disabled':''}>↩️ رجوع</button></div></div>${msgBox()}`;
  }

  // ---------- السجل ----------
  function entryHtml(e){
    const v=!!e.voided_at, sign=e.direction==='in'?'+':'−', bal=find(e.student_key)?find(e.student_key).balance:null;
    let h=`<div class="row" style="align-items:flex-start${v?';opacity:.6':''}"><span>${e.direction==='in'?'🟢':'🔴'} <b>${esc(e.student_name)}</b>
      <div class="hint">${esc(stamp(e.created_at))} · ${esc(W.kindLabel(e.kind))}${e.value_egp!=null?` · ${n(e.value_egp)} جنيه`:''}${e.batch_id?' · 📦 دفعة':''}</div>
      ${e.reason?`<div class="hint">📝 ${esc(e.reason)}</div>`:''}
      ${v?`<div class="warn" style="${WARN}">↩️ ملغي ${esc(stamp(e.voided_at))}: ${esc(e.void_reason)}</div>`:''}</span>
      <span style="text-align:center"><b style="font-size:1.1rem${v?';text-decoration:line-through':''}">${sign}${n(e.qty)}</b>${v?'':`<div><button class="btn sec" style="${SB}" data-a="void" data-id="${esc(e.id)}">↩️ إلغاء</button></div>`}</span></div>`;
    if(S.vd&&S.vd.id===e.id){
      h+=`<div class="card2"><b>↩️ إلغاء العملية</b><div class="hint">${e.direction==='out'?'الكوبونات هترجع لرصيد المخدوم.':'الكوبونات المضافة هتتشال من رصيد المخدوم.'} الإلغاء نهائي وما فيش «فك إلغاء».</div>
        ${bal!=null&&W.voidBlocked(e,bal)?'<div class="warn">⚠️ الرصيد الحالي أقل من الكمية دي، فالسيرفر هيرفض الإلغاء (المخدوم صرف منها).</div>':''}
        <div class="fld"><label for="wv-r">سبب الإلغاء (إجباري)</label><input id="wv-r" type="text" maxlength="500" value="${esc(S.vd.reason)}" autocomplete="off"></div>
        <div style="display:flex;gap:8px"><button class="btn" data-a="voidsubmit"${S.opBusy?' disabled':''}>تأكيد الإلغاء</button><button class="btn sec" data-a="voidcancel"${S.opBusy?' disabled':''}>رجوع</button></div></div>`;
    }
    return h;
  }
  function ledTab(){
    const L=S.led, fb=(f,v,l)=>`<button class="btn${L[f]===v?'':' sec'}" style="${SB}" data-a="lf" data-f="${f}" data-v="${v}">${l}</button>`;
    let body;
    if(L.busy&&!L.rows.length) body='<div class="ph">جارٍ تحميل السجل…</div>';
    else if(L.err&&!L.rows.length) body=`<div class="err">${esc(L.err)}</div>`;
    else if(!L.rows.length) body='<div class="card2"><div class="hint">مفيش عمليات مطابقة.</div></div>';
    else body=`<div class="card2">${L.rows.map(entryHtml).join('')}${L.more?`<button class="btn sec" data-a="ledmore"${L.busy?' disabled':''}>عرض المزيد</button>`:''}</div>`;
    return `<div class="card2"><b>📜 سجل العمليات</b><div class="hint">كل صرف وإضافة وإلغاء بيتسجّل هنا ومفيش تعديل ولا حذف.</div>${picker('l')}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0">${fb('kind','','كل الأنواع')}${fb('kind','gift','🎁 هدية')}${fb('kind','trip','🚌 رحلة')}${fb('kind','manual','✍️ يدوي')}${fb('kind','paper','📄 ورقي')}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0">${fb('dir','','الاتنين')}${fb('dir','out','🔴 صرف')}${fb('dir','in','🟢 إضافة')}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0">${fb('status','all','الكل')}${fb('status','active','غير الملغية')}${fb('status','voided','الملغية')}</div>
      <div style="display:flex;gap:8px"><div class="fld" style="flex:1"><label for="wl-f">من</label><input id="wl-f" type="date" value="${esc(L.from)}"></div><div class="fld" style="flex:1"><label for="wl-t">إلى</label><input id="wl-t" type="date" value="${esc(L.to)}"></div></div>
      <button class="btn sec" style="${SB}" data-a="ledreload"${L.busy?' disabled':''}>🔄 تحديث السجل</button> <button class="btn${L.showBatches?'':' sec'}" style="${SB}" data-a="batches">📦 الدفعات</button>${msgBox()}</div>${L.showBatches?batchesHtml():''}${body}`;
  }

  // ---------- إعدادات ----------
  function setTab(){
    const d=S.data, cf=S.confirm;
    return `<div class="card2"><b>📅 تاريخ بداية الرصيد</b>
      <div class="hint">الكوبونات المكسوبة قبل التاريخ ده ما بتتحسبش. لازم يتحدد قبل أي صرف أو إضافة أو تسوية، ولو اتغيّر بعد كده كل الأرصدة بتتغيّر.</div>
      <div class="fld"><label for="ws">التاريخ</label><input id="ws" type="date" max="${esc(key())}" value="${esc(S.draftStart??d.start)}"></div>
      <button class="btn" data-a="savestart">💾 حفظ التاريخ</button>
      ${cf&&cf.type==='start'?`<div class="warn">⚠️ التاريخ الحالي ${esc(d.start)} وهيتغيّر لـ ${esc(cf.value)}. كل الأرصدة هتتغيّر فوراً. تأكيد؟<div style="display:flex;gap:8px;margin-top:6px"><button class="btn" data-a="confirmstart">أيوه، غيّره</button><button class="btn sec" data-a="cancelconfirm">إلغاء</button></div></div>`:''}</div>
      <div class="card2"><b>🚌 قيمة خصم الرحلة</b>
      <div class="hint">كل 100 كوبون = <b>${n(d.rate)}</b> جنيه (الحالي).</div>
      <div class="fld"><label for="wr">جنيه لكل 100 كوبون</label><input id="wr" type="number" min="1" max="10000" step="any" inputmode="decimal" value="${esc(S.draftRate??d.rate)}"></div>
      <button class="btn" data-a="saverate">💾 حفظ المعدل</button></div>
      <div class="card2"><b>👀 ظهور الرصيد للمخدومين</b>
      <div class="hint">الحالة: <b>${d.visible?'ظاهر ✅':'مخفي 🔒'}</b>. لما يظهر، كل مخدوم يشوف في «حسابي» رصيده وآخر 30 عملية بس، من غير الأسباب والملاحظات.</div>
      ${d.visible?'<button class="btn sec" data-a="visoff">🙈 إخفاء الرصيد</button>':d.startSet?'<button class="btn" data-a="visask">👀 إظهار الرصيد للمخدومين</button>':'<div class="warn">🔒 حدّد تاريخ بداية الرصيد الأول.</div>'}
      ${cf&&cf.type==='vis'?'<div class="warn">⚠️ كل المخدومين هيشوفوا أرصدتهم. تأكيد؟<div style="display:flex;gap:8px;margin-top:6px"><button class="btn" data-a="visok">أيوه، أظهره</button><button class="btn sec" data-a="cancelconfirm">إلغاء</button></div></div>':''}</div>
      ${msgBox()}`;
  }

  // ---------- دفعات التسوية (داخل السجل) ----------
  function batchesHtml(){
    const B=S.bt; let body;
    if(B.busy&&!B.rows.length) body='<div class="ph">جارٍ تحميل الدفعات…</div>';
    else if(B.err) body=`<div class="err">${esc(B.err)}</div>`;
    else if(!B.rows.length) body='<div class="hint">مفيش دفعات تسوية لسه.</div>';
    else body=B.rows.map(b=>{
      const st=W.batchStatus(b);
      let h=`<div class="row" style="align-items:flex-start${st==='voided'?';opacity:.6':''}"><span>📦 <b>${esc(en(rangeLabel(b.from,b.to)))}</b><div class="hint">${esc(stamp(b.created_at))} · ${n(b.students)} مخدوم · ${n(b.total)} كوبون${st==='partial'?` · الفعّال ${n(b.active_students)} (${n(b.active_total)} كوبون)`:''}</div>${st==='voided'?`<div class="warn" style="${WARN}">↩️ ملغاة بالكامل</div>`:''}</span>${st==='voided'?'':`<button class="btn sec" style="${SB}" data-a="vbatch" data-id="${esc(b.batch_id)}">↩️ إلغاء الدفعة</button>`}</div>`;
      if(S.vb&&S.vb.id===b.batch_id) h+=`<div class="card2"><b>↩️ إلغاء دفعة التسوية</b><div class="hint">هيتلغي صرف كل المخدومين اللي لسه فعّالين في الدفعة (${n(b.active_students)} مخدوم، ${n(b.active_total)} كوبون) وكوبوناتهم هترجع لأرصدتهم. نهائي وما فيش «فك إلغاء».</div>
        <div class="fld"><label for="wb-r">سبب إلغاء الدفعة (إجباري)</label><input id="wb-r" type="text" maxlength="500" value="${esc(S.vb.reason)}" autocomplete="off"></div>
        <div style="display:flex;gap:8px"><button class="btn" data-a="vbsubmit"${S.opBusy?' disabled':''}>تأكيد إلغاء الدفعة</button><button class="btn sec" data-a="vbcancel"${S.opBusy?' disabled':''}>رجوع</button></div></div>`;
      return h;
    }).join('');
    return `<div class="card2"><b>📦 دفعات التسوية</b><div class="hint">آخر 50 دفعة. الفرق بين العدد الكلي والفعّال معناه إن بعض عملياتها اتلغت لوحدها من السجل.</div>${body}<button class="btn sec" style="${SB}" data-a="batches" data-r="1">🔄 تحديث الدفعات</button></div>`;
  }

  // ---------- تسوية الأسبوع ----------
  const stlPeriod=()=>W.periodFor(S.st.mode,key(),S.st.from,S.st.to);
  function previewHtml(){
    const pv=S.st.pv, t=W.previewTotals(pv.rows,S.st.excluded), ov=pv.overlaps.length>0, blocked=!t.students||(ov&&!S.st.force);
    let h=`<div class="card2"><b>🔍 معاينة التسوية</b><div class="hint">الفترة الفعلية: <b>${esc(en(rangeLabel(pv.from,pv.to)))}</b></div>`;
    if(pv.clamped) h+=`<div class="warn">الفترة اتقصّت: مفيش حاجة بتتسوّى قبل تاريخ بداية الرصيد (${esc(pv.start)}) أو بعد النهارده.</div>`;
    if(ov) h+=`<div class="warn">⚠️ فيه تسوية غير ملغية متداخلة مع الفترة دي:${pv.overlaps.map(o=>`<div>📦 ${esc(en(rangeLabel(o.from,o.to)))} — ${n(o.students)} مخدوم، ${n(o.total)} كوبون (${esc(stamp(o.created_at))})</div>`).join('')}<div style="margin-top:6px"><button class="btn${S.st.force?'':' sec'}" style="${SB}" data-a="stforce">${S.st.force?'☑':'☐'} أعرف إن فيه تسوية متداخلة وعايز أكمل</button></div><div class="hint">الأحسن تلغي الدفعة السابقة من «السجل ← 📦 الدفعات» بدل ما تسوّي فوقها.</div></div>`;
    if(!pv.rows.length) return h+'<div class="hint">مفيش مخدوم عنده كوبونات في الفترة دي.</div></div>';
    h+=`<div class="hint">المحدّد: <b>${n(t.students)}</b> مخدوم، إجمالي <b>${n(t.total)}</b> كوبون${t.capped?` · ⚠️ ${n(t.capped)} رصيدهم أقل من كوبونات الفترة (هيتسوّوا بالمتاح)`:''}${t.zero?` · ${n(t.zero)} رصيدهم صفر (مش هيتسوّوا)`:''}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0"><button class="btn sec" style="${SB}" data-a="stall">✓ تحديد الكل</button><button class="btn sec" style="${SB}" data-a="stnone">☐ إلغاء الكل</button></div>
      ${pv.rows.map(r=>{ const off=r.qty<=0, on=!off&&!S.st.excluded.has(r.key);
        return `<div class="row" style="align-items:flex-start${off?';opacity:.55':''}"><span>${off?'⛔':`<button class="btn${on?'':' sec'}" style="${SB}" data-a="stx" data-k="${esc(r.key)}">${on?'☑':'☐'}</button>`} ${esc(r.name)}${r.archived?' 🎓':''}<div class="hint">${esc(r.grade||'—')} · كوبونات الفترة ${n(r.count)} · الرصيد ${n(r.balance)}${r.capped&&!off?` · <span class="warn" style="${WARN}">⚠️ هيتسوّى ${n(r.qty)} بس</span>`:''}${off?' · رصيده صفر — مش هيتسوّى':''}</div></span><span style="text-align:center"><b>${n(r.qty)}</b><div class="hint">هيتسوّى</div></span></div>`; }).join('')}
      <button class="btn" data-a="streview"${blocked?' disabled':''} style="margin-top:8px">متابعة للتأكيد</button></div>`;
    return h;
  }
  function stlTab(){
    if(!S.data.startSet) return lock();
    if(S.op&&S.op.type==='stl') return confirmBox();
    const st=S.st, per=stlPeriod(), mb=(m,l)=>`<button class="btn${st.mode===m?'':' sec'}" style="${SB}" data-a="stmode" data-m="${m}">${l}</button>`;
    let h=`<div class="card2"><b>🧹 تسوية الأسبوع</b><div class="hint">لو وزّعت الكوبونات الأسبوعية ورقياً، التسوية بتصفّر <b>كوبونات الفترة المختارة بس</b> (بتتسجّل صرف «📄 تسليم ورقي» لكل مخدوم تحت دفعة واحدة، وتقدر تلغيها). مش بتمسّ كوبونات الأسابيع التانية. الرقم ممكن يختلف عن التقرير الورقي لمخدوم حلّ نفس الإصحاح من حسابين (هنا بيتحسب مرة).</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">${mb('prev','الأسبوع اللي فات')}${mb('cur','الأسبوع الحالي')}${mb('custom','تاريخ يدوي')}</div>
      ${st.mode==='custom'?`<div style="display:flex;gap:8px"><div class="fld" style="flex:1"><label for="wt-f">من</label><input id="wt-f" type="date" value="${esc(st.from)}"></div><div class="fld" style="flex:1"><label for="wt-t">إلى</label><input id="wt-t" type="date" value="${esc(st.to)}"></div></div>`:''}
      <div class="hint">${per?`الفترة: <b>${esc(en(rangeLabel(per[0],per[1])))}</b>`:'اختر تاريخ صحيح (من قبل إلى، وأقصاها 400 يوم).'}</div>
      <button class="btn" data-a="stpreview"${per&&!st.busy?'':' disabled'}>🔍 معاينة (بدون أي تغيير)</button></div>`;
    if(st.pv) h+=previewHtml();
    return h+msgBox();
  }

  // ---------- الأرشيف ----------
  function arcListHtml(){
    const rows=W.archiveRows(S.data.rows,S.arc.q);
    if(!rows.length) return '<div class="hint">مفيش خريجين مؤرشفين ولا حسابات ممسوحة لسه.</div>';
    return rows.map(r=>{
      const ex=!!S.arc.exported[r.key], pg=S.arc.pg===r.key;
      let h=`<div class="row" style="align-items:flex-start"><span>👤 <b>${esc(r.name)}</b> <span class="hint" style="display:inline">${r.orphan?'🗑️ حسابه اتمسح':'🎓 خريج'}</span><div class="hint">${esc(r.grade||'—')} · الرصيد ${n(r.balance)} · ${n(r.ledger_n)} عملية في السجل${r.orphan?'':' · المكسوب من نتايج امتحاناته مش بيتمسح من هنا'}</div></span>
        <span style="display:flex;flex-direction:column;gap:6px"><button class="btn sec" style="${SB}" data-a="arcexp" data-k="${esc(r.key)}"${S.arc.busyKey?' disabled':''}>📤 تصدير</button>${W.canPurge(r)?`<button class="btn${ex?'':' sec'}" style="${SB}" data-a="purge" data-k="${esc(r.key)}">🗑️ مسح</button>`:''}</span></div>`;
      if(pg) h+=`<div class="card2"><b>🗑️ مسح محفظة ${esc(r.name)} نهائياً</b><div class="warn">هيتمسح كل سجل عملياته (${n(r.ledger_n)} عملية) نهائياً ومفيش رجوع. نتايج الامتحانات ما بتتأثرش. اتصدّر ملف Excel بالسجل قبل كده ✅</div>
        <div class="fld"><label for="wa-t">اكتب اسمه للتأكيد: <b>${esc(r.name)}</b></label><input id="wa-t" type="text" value="${esc(S.arc.typed)}" autocomplete="off"></div>
        <div style="display:flex;gap:8px"><button class="btn" data-a="purgeok"${S.opBusy?' disabled':''}>🗑️ مسح نهائي</button><button class="btn sec" data-a="purgecancel"${S.opBusy?' disabled':''}>رجوع</button></div></div>`;
      return h;
    }).join('');
  }
  function arcTab(){
    return `<div class="card2"><b>🗄️ أرشيف الخريجين</b><div class="hint">الخريجين المؤرشفين، واللي حسابهم اتمسح وفضل له سجل. الخطوات: <b>1) تصدير Excel</b> لرصيده وسجله، <b>2) مسح</b> بتأكيد باسمه. المسح بيشيل سجل عملياته بس (نتايج الامتحانات ما بتتلمسش)، وممنوع قبل التصدير.</div>
      <div class="fld"><label for="wa-q">🔎 بحث بالاسم</label><input id="wa-q" type="search" value="${esc(S.arc.q)}" autocomplete="off"></div>
      <div id="wal">${arcListHtml()}</div>${msgBox()}</div>`;
  }
  async function exportStudent(k){
    const r=find(k); if(!r||S.arc.busyKey) return; S.arc.busyKey=k; S.msg=''; paint();
    try{
      let all=[],off=0;
      for(;;){ const j=W.parseLedger(await call(W.ledgerPath({key:k,limit:500,offset:off}))); all=all.concat(j.slice(0,500)); if(j.length<=500||off>=20000) break; off+=500; }
      const sh=W.archiveSheet(r,all.slice().reverse());
      saveXlsx(buildXlsx({rows:sh.rows,styles:sh.styles,widths:[18,18,10,10,12,32,22,22,8],sheetName:'المحفظة'}),`coupon_wallet_${r.name.replace(/[\\/:*?"<>|\s]+/g,'_')}_${key()}.xlsx`);
      S.arc.exported[k]=true; S.msg=`✅ اتصدّر ملف Excel (${all.length} عملية). دلوقتي تقدر تمسح.`;
    }catch(e){ S.msg=en(W.errText(e.status,e.body)); }
    S.arc.busyKey=''; paint();
  }
  async function loadBatches(){
    const B=S.bt; if(B.busy) return; B.busy=true; B.err=''; paint();
    try{ B.rows=W.parseBatches(await rpc('coupon_batches')); B.loaded=true; }catch(e){ B.err=en(W.errText(e.status,e.body)); }
    B.busy=false; paint();
  }

  function paint(){
    const d=S.data, tb=([t,l])=>`<button class="btn${S.tab===t?'':' sec'}" style="${SB}" data-a="tab" data-t="${t}">${l}</button>`;
    let body;
    if(S.busy&&!d) body='<div class="ph">جارٍ تحميل الأرصدة…</div>';
    else if(!d) body=`<div class="err">${esc(S.err||'تعذّر تحميل الأرصدة.')}</div>`;
    else body=S.tab==='set'?setTab():S.tab==='stl'?stlTab():S.tab==='fair'?'<div id="fairhost"></div>':S.tab==='arc'?arcTab():S.tab==='led'?ledTab():genTab();
    root.innerHTML=`<div class="card2"><b>💰 محفظة الكوبونات</b>
      <div class="hint">رصيد كل مخدوم = المكسوب (١٠ كوبونات لكل إصحاح أول محاولة) + المضاف − المصروف. المخدوم = نفس الاسم بغض النظر عن الصف أو عدد الحسابات.</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">${TABS.map(tb).join('')}<button class="btn sec" style="${SB}" data-a="refresh"${S.busy?' disabled':''}>🔄 تحديث</button></div>
      ${d&&S.err?`<div class="err">${esc(S.err)}</div>`:''}${d?`<div class="hint">آخر تحديث للأرصدة: ${esc(stamp(d.at))}</div>`:''}</div>${body}`;
    if(S.tab==='fair'&&d){ const h=root.querySelector('#fairhost'); if(h){ h.replaceChildren(F.el); F.refresh(); } }   // (v9.551)
  }

  // ---------- تحميل ----------
  async function load(){
    S.busy=true; S.err=''; paint();
    try{ S.data=W.parseBalances(await rpc('coupon_balances')); }
    catch(e){ S.err=en(W.errText(e.status,e.body)); if(!S.data) S.data=null; }
    S.busy=false; paint();
  }
  async function loadLedger(more){
    const L=S.led; if(L.busy) return;
    L.busy=true; L.err=''; if(!more){ L.offset=0; } paint();
    try{
      const j=await call(W.ledgerPath({key:L.key,kind:L.kind,dir:L.dir,status:L.status,from:L.from,to:L.to,offset:L.offset}));
      const rows=W.parseLedger(j); L.more=rows.length>W.LEDGER_PAGE; const page=rows.slice(0,W.LEDGER_PAGE);
      L.rows=more?L.rows.concat(page):page; L.offset=L.rows.length; L.loaded=true; L.stale=false;
    }catch(e){ L.err=en(W.errText(e.status,e.body)); if(!more) L.rows=[]; }
    L.busy=false; paint();
  }
  async function save(name,body,okMsg){
    S.msg=''; S.err='';
    try{
      const j=await rpc(name,body);
      S.msg=okMsg; S.confirm=null; S.draftStart=undefined; S.draftRate=undefined; S.led.stale=true;
      if(j&&S.data){ S.data.start=typeof j.start==='string'?j.start:''; S.data.startSet=!!S.data.start; const r=Number(j.rate); if(r>0) S.data.rate=r; }
      await load();
    }catch(e){
      if(e.body&&/confirm_required/.test(String(e.body.message||''))){ S.confirm={type:'start',value:body.p_date}; paint(); return; }
      S.msg=en(W.errText(e.status,e.body)); paint();
    }
  }
  // تنفيذ عملية (صرف/إضافة/إلغاء): بعدها نعيد تحميل الأرصدة، والسجل يتحمّل عند فتحه
  async function run(fn,body,okMsg,after){
    if(S.opBusy) return; S.opBusy=true; S.msg=''; paint();
    try{
      const j=await rpc(fn,body); S.msg=typeof okMsg==='function'?okMsg(j):okMsg; after&&after(); S.led.stale=true; S.bt.loaded=false; S.opBusy=false; await load();
      if(S.tab==='led'){ await loadLedger(false); if(S.led.showBatches) await loadBatches(); }
    }catch(e){
      S.msg=en(W.errText(e.status,e.body)); S.opBusy=false;
      if(e.body&&/insufficient|would_go_negative|already_voided|overlap|nothing_to_settle/.test(String(e.body.message||''))){ S.op=null; S.st.pv=null; S.st.excluded=new Set(); S.st.force=false; await load(); if(S.tab==='led'&&S.led.showBatches) await loadBatches(); } else paint();
    }
  }

  root.onclick=async(e)=>{
    const t=e.target.closest('[data-a]'); if(!t||t.disabled) return; const a=t.dataset.a, D=t.dataset;
    if(a==='tab'){
      S.tab=TABS.some(x=>x[0]===D.t)?D.t:'gen'; S.sh=null; S.msg=''; S.confirm=null; S.op=null; S.vd=null; S.vb=null; S.arc.pg=null; paint();
      if(S.tab==='led'&&S.data&&(S.led.stale||!S.led.loaded)) await loadLedger(false);
      return;
    }
    if(a==='refresh'){ await load(); if(S.tab==='led') await loadLedger(false); return; }
    if(!S.data) return;
    if(a==='grade'){ S.grade=GRADES.includes(D.g)?D.g:''; paint(); return; }
    if(a==='status'){ S.status=['active','grad','all'].includes(D.s)?D.s:'active'; paint(); return; }
    if(a==='sort'){ S.sort=['balance','name','earned','grade'].includes(D.s)?D.s:'balance'; paint(); return; }
    if(a==='xlsx'){ try{ const rows=view(); if(!rows.length){ S.msg='مفيش صفوف للتصدير.'; paint(); return; } downloadXlsx(rows,{start:S.data.start}); S.msg='✅ جارٍ تنزيل ملف Excel'; }catch(x){ console.error('[wallet] xlsx',x); S.msg='تعذّر إنشاء الملف.'; } const m=$('#wmsg'); if(m) m.textContent=S.msg; return; }
    // منتقي المخدوم
    if(a==='pick'){ const c=['f','g','l'].includes(D.c)?D.c:'f', o=ctxObj(c); if(!find(D.k)) return; o.key=D.k; S.pq[c]=''; S.msg=''; if(c==='l'){ S.led.stale=true; paint(); await loadLedger(false); return; } paint(); return; }
    if(a==='unpick'){ const c=['f','g','l'].includes(D.c)?D.c:'f'; ctxObj(c).key=''; if(c==='f') S.f.qty=''; if(c==='g') S.g.qty=''; if(c==='l'){ S.led.stale=true; paint(); await loadLedger(false); return; } paint(); return; }
    // عام: الكروت ولوحة العملية
    if(a==='card'){ S.open=S.open===D.k?'':D.k; S.msg=''; paint(); return; }
    if(a==='do'){ await openSheet(D.t,D.k); return; }
    if(a==='shclose'){ if(S.opBusy) return; S.sh=null; S.vd=null; S.msg=''; paint(); return; }
    if(a==='rsn'){ if(!S.sh||!REASONS[S.sh.type]) return; const v=REASONS[S.sh.type][Number(D.i)]; if(!v) return; form().reason=v; S.msg=''; paint(); return; }
    if(a==='chip'){ if(!S.sh) return; form().qty=String(D.v); S.msg=''; paint(); return; }
    if(a==='shok'){
      if(!S.sh||S.sh.type==='undo') return;
      const c=check(); if(!c.ok){ S.msg=c.err; paint(); return; }
      const h=S.sh, done=()=>{ S.sh=null; };
      if(h.type==='add') await run('add_coupons',Object.assign({p_key:h.key,p_qty:c.qty,p_reason:c.reason},form().hidden?{p_hidden:true}:{}),'✅ اتضافت الكوبونات',done);   // p_hidden بيتبعت لو متعلّم بس (الافتراضي false على السيرفر)
      else await run('redeem_coupons',Object.assign({p_key:h.key,p_qty:c.qty,p_kind:h.type,p_reason:c.reason||null},form().hidden?{p_hidden:true}:{}),'✅ اتسجّل الصرف',done);
      return;
    }
    if(a==='cancelop'){ S.op=null; S.msg=''; paint(); return; }
    if(a==='doop'){
      const op=S.op; if(!op) return;
      if(op.type==='stl') await run('settle_period',{p_from:op.range[0],p_to:op.range[1],p_exclude:op.exclude,p_force:op.force},(j)=>`✅ اتسوّى ${j.students} مخدوم، إجمالي ${j.total} كوبون (الفترة ${j.from} → ${j.to}). تقدر تلغي الدفعة من «السجل ← 📦 الدفعات».`,()=>{ S.op=null; S.st.pv=null; S.st.excluded=new Set(); S.st.force=false; });
      return;
    }
    // السجل
    if(a==='lf'){ if(['kind','dir','status'].includes(D.f)){ S.led[D.f]=D.v; S.vd=null; paint(); await loadLedger(false); } return; }
    if(a==='ledreload'){ await loadLedger(false); return; }
    if(a==='ledmore'){ await loadLedger(true); return; }
    if(a==='void'){ S.vd={id:D.id,reason:''}; S.msg=''; paint(); return; }
    if(a==='voidcancel'){ S.vd=null; paint(); return; }
    if(a==='voidsubmit'){
      const r=W.cleanReason(S.vd&&S.vd.reason); if(!r){ S.msg='سبب الإلغاء إجباري.'; paint(); return; }
      await run('void_ledger_entry',{p_id:S.vd.id,p_reason:r},'✅ اتلغت العملية',()=>{ S.vd=null; S.sh=null; }); return;
    }
    // تسوية الأسبوع
    if(a==='stmode'){ const m=['prev','cur','custom'].includes(D.m)?D.m:'prev'; if(m==='custom'&&S.st.mode!=='custom'){ const d=W.periodFor(S.st.mode==='cur'?'cur':'prev',key()); S.st.from=d[0]; S.st.to=d[1]; } S.st.mode=m; S.st.pv=null; S.st.excluded=new Set(); S.st.force=false; S.msg=''; paint(); return; }
    if(a==='stpreview'){
      const per=stlPeriod(); if(!per){ S.msg='اختر فترة صحيحة.'; paint(); return; }
      S.st.busy=true; S.msg=''; S.st.pv=null; paint();
      try{ S.st.pv=W.parsePreview(await rpc('preview_settlement',{p_from:per[0],p_to:per[1]})); S.st.range=per; S.st.excluded=new Set(); S.st.force=false; }
      catch(e){ S.msg=en(W.errText(e.status,e.body)); }
      S.st.busy=false; paint(); return;
    }
    if(a==='stx'){ if(S.st.excluded.has(D.k)) S.st.excluded.delete(D.k); else S.st.excluded.add(D.k); paint(); return; }
    if(a==='stall'){ S.st.excluded=new Set(); paint(); return; }
    if(a==='stnone'){ S.st.excluded=new Set((S.st.pv?S.st.pv.rows:[]).filter(r=>r.qty>0).map(r=>r.key)); paint(); return; }
    if(a==='stforce'){ S.st.force=!S.st.force; paint(); return; }
    if(a==='streview'){
      const pv=S.st.pv; if(!pv) return; const t=W.previewTotals(pv.rows,S.st.excluded);
      if(!t.students){ S.msg='مفيش حد محدّد للتسوية.'; paint(); return; }
      if(pv.overlaps.length&&!S.st.force){ S.msg='فيه تسوية متداخلة: علّم «أعرف إن فيه تسوية متداخلة» لو عايز تكمل.'; paint(); return; }
      const exc=pv.rows.filter(r=>r.qty>0&&S.st.excluded.has(r.key)).map(r=>r.key), force=pv.overlaps.length>0&&S.st.force;
      S.msg=''; S.op={type:'stl',range:S.st.range,exclude:exc,force,lines:[en(W.settleSummary({from:pv.from,to:pv.to,students:t.students,total:t.total})),...(exc.length?[`مستبعد ${exc.length} مخدوم`]:[]),...(t.capped?[`${t.capped} مخدوم هيتسوّوا بالمتاح من رصيدهم (أقل من كوبونات الفترة)`]:[]),...(force?['⚠️ تسوية فوق تسوية سابقة متداخلة (بتأكيد صريح)']:[])]}; paint(); return;
    }
    // الدفعات (داخل السجل)
    if(a==='batches'){ if(D.r){ await loadBatches(); return; } S.led.showBatches=!S.led.showBatches; S.vb=null; paint(); if(S.led.showBatches&&!S.bt.loaded) await loadBatches(); return; }
    if(a==='vbatch'){ S.vb={id:D.id,reason:''}; S.msg=''; paint(); return; }
    if(a==='vbcancel'){ S.vb=null; paint(); return; }
    if(a==='vbsubmit'){
      const r=W.cleanReason(S.vb&&S.vb.reason); if(!r){ S.msg='سبب إلغاء الدفعة إجباري.'; paint(); return; }
      await run('void_batch',{p_batch:S.vb.id,p_reason:r},(j)=>`✅ اتلغت الدفعة (${j.students} مخدوم، ${j.total} كوبون رجعوا لأرصدتهم)`,()=>{ S.vb=null; }); return;
    }
    // الأرشيف
    if(a==='arcexp'){ await exportStudent(D.k); return; }
    if(a==='purge'){ const r=find(D.k); if(!r||!W.canPurge(r)) return; if(!S.arc.exported[D.k]){ S.msg='🔒 صدّر ملف Excel الأول (زر «📤 تصدير») وبعدها تقدر تمسح.'; paint(); return; } S.arc.pg=D.k; S.arc.typed=''; S.msg=''; paint(); return; }
    if(a==='purgecancel'){ S.arc.pg=null; paint(); return; }
    if(a==='purgeok'){
      const k=S.arc.pg, r=find(k); if(!r) return;
      if(!S.arc.exported[k]){ S.msg='🔒 صدّر ملف Excel الأول.'; paint(); return; }
      if(!W.purgeNameOk(S.arc.typed,r.name)){ S.msg='الاسم المكتوب مش مطابق. اكتب اسم المخدوم زي ما هو ظاهر.'; paint(); return; }
      await run('purge_graduate_wallet',{p_key:k},(j)=>`✅ اتمسح سجل ${r.name} (${j.rows} عملية)`,()=>{ S.arc.pg=null; S.arc.typed=''; delete S.arc.exported[k]; }); return;
    }
    // إعدادات
    if(a==='savestart'){
      const v=S.draftStart??S.data.start;
      if(!W.validStart(v,key())){ S.msg='اختر تاريخ صحيح (مش في المستقبل).'; paint(); return; }
      if(S.data.startSet&&v===S.data.start){ S.msg='ده نفس التاريخ المحفوظ.'; paint(); return; }
      if(S.data.startSet){ S.confirm={type:'start',value:v}; S.msg=''; paint(); return; }
      await save('set_coupon_start',{p_date:v,p_confirm:false},'✅ اتحفظ تاريخ البداية'); return;
    }
    if(a==='confirmstart'){ const v=S.confirm&&S.confirm.value; if(v) await save('set_coupon_start',{p_date:v,p_confirm:true},'✅ اتغيّر تاريخ البداية'); return; }
    if(a==='visask'){ if(!S.data.startSet) return; S.confirm={type:'vis'}; S.msg=''; paint(); return; }
    if(a==='visok'){ if(S.confirm&&S.confirm.type==='vis') await save('set_coupon_student_visible',{p_visible:true},'✅ الرصيد بقى ظاهر للمخدومين'); return; }
    if(a==='visoff'){ await save('set_coupon_student_visible',{p_visible:false},'✅ الرصيد اتخفى'); return; }
    if(a==='cancelconfirm'){ S.confirm=null; paint(); return; }
    if(a==='saverate'){
      const v=S.draftRate??S.data.rate;
      if(!W.validRate(v)){ S.msg='اكتب معدل صحيح (أكبر من صفر).'; paint(); return; }
      await save('set_coupon_trip_rate',{p_rate:Number(v)},'✅ اتحفظ معدل الرحلة'); return;
    }
  };
  // الكتابة بتحدّث الحالة بس (من غير إعادة رسم) عشان الكيبورد ما يقفلش
  root.oninput=(e)=>{
    const id=e.target.id, v=e.target.value;
    if(id==='wq'){ S.q=v; const l=$('#wl'); if(l) l.innerHTML=listHtml(); }
    else if(id==='ws') S.draftStart=v; else if(id==='wr') S.draftRate=v;
    else if((id==='sh-q'||id==='sh-r')&&S.sh){ form()[id==='sh-q'?'qty':'reason']=v; const h=$('#sh-after'); if(h) h.innerHTML=afterText(); }
    else if(id==='wv-r'){ if(S.vd) S.vd.reason=v; }
    else if(id==='wb-r'){ if(S.vb) S.vb.reason=v; }
    else if(id==='wa-t') S.arc.typed=v;
    else if(id==='wa-q'){ S.arc.q=v; const l=$('#wal'); if(l) l.innerHTML=arcListHtml(); }
    else if(id==='wp-l'){ const c=id.slice(3); S.pq[c]=v; const l=$('#wpl-'+c); if(l) l.innerHTML=pickList(c); }
  };
  root.onchange=async(e)=>{
    const id=e.target.id, v=e.target.value;
    if(id==='sh-h'){ if(S.sh&&S.sh.type!=='undo') form().hidden=!!e.target.checked; return; }   // (v9.553) إخفاء الملاحظة عن المخدوم
    if(id==='ws') S.draftStart=v; else if(id==='wr') S.draftRate=v;
    else if(id==='wl-f'||id==='wl-t'){ S.led[id==='wl-f'?'from':'to']=v; await loadLedger(false); }
    else if(id==='wt-f'||id==='wt-t'){ S.st[id==='wt-f'?'from':'to']=v; S.st.pv=null; S.st.excluded=new Set(); S.st.force=false; paint(); }
  };
  await load();
}
