// (v9.546/v9.547) 💰 محفظة الكوبونات — المالك فقط.
// 1-أ: «الأرصدة» + «إعدادات» (تاريخ البداية + معدل الرحلة). 1-ب: «صرف» + «إضافة يدوية» + «السجل» (فلاتر + إلغاء).
// التسوية والأرشيف في 1-ج. المنطق في js/wallet.js، والحساب والفحص الفعلي على السيرفر (الدوال بتتحقق من الدور والرصيد).
import * as SY from '../../js/sync.js';
import {esc} from '../../js/consts.js';
import {key,n} from '../../js/dates.js';
import {SB} from '../../js/sapi.js';
import * as W from '../../js/wallet.js';
import {GRADES} from '../../js/coupons.js';
import {buildXlsx} from '../../js/xlsx-lite.js';

const LIMIT=300;   // أقصى عدد صفوف أرصدة بتترسم مرة واحدة (البحث بيضيّق)
const stamp=(t)=>t?new Date(t).toLocaleString('ar-EG',{dateStyle:'medium',timeStyle:'short'}):'—';
async function call(path,opts){
  const r=await SY.staffApi(path,opts);
  let j=null; try{ j=await r.json(); }catch(e){}
  if(!r.ok){ const e=new Error('HTTP '+r.status); e.status=r.status; e.body=j; throw e; }
  return j;
}
const rpc=(name,body)=>call('/rest/v1/rpc/'+name,{method:'POST',body:body||{}});
function downloadXlsx(rows,meta){
  const {rows:rr,styles}=W.sheetRows(rows,meta), bytes=buildXlsx({rows:rr,styles,widths:[28,20,10,12,12,12,12],sheetName:'الأرصدة'});
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  const a=document.createElement('a'); a.href=url; a.download=`coupon_balances_${key()}.xlsx`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
const TABS=[['bal','📊 الأرصدة'],['out','💸 صرف'],['in','➕ إضافة يدوية'],['led','📜 السجل'],['set','⚙️ إعدادات']];
const WARN='display:inline;padding:1px 6px;font-size:.75rem';

export async function mount(el,{role}={}){
  if(role!=='owner'){ el.innerHTML='<div class="ph">هذه الصفحة للمالك فقط.</div>'; return; }
  if(!SY.enabled()){ el.innerHTML='<div class="ph">المزامنة غير مفعّلة (js/config.js فاضي).</div>'; return; }
  const S={tab:'bal',data:null,busy:false,err:'',q:'',grade:'',status:'active',sort:'balance',msg:'',confirm:null,
    f:{key:'',kind:'gift',qty:'',reason:''},          // صرف
    g:{key:'',qty:'',reason:''},                      // إضافة يدوية
    pq:{f:'',g:'',l:''},                              // نص بحث المخدوم لكل منتقي
    op:null,opBusy:false,                             // عملية منتظرة التأكيد
    led:{rows:[],loaded:false,stale:true,busy:false,more:false,err:'',key:'',kind:'',dir:'',status:'all',from:'',to:'',offset:0},
    vd:null};                                         // إلغاء جاري: {id,reason}
  const root=document.createElement('div'); root.className='gate'; root.style.maxWidth='720px'; el.replaceChildren(root);
  const $=(s)=>root.querySelector(s);
  const view=()=>W.sortRows(W.filterRows(S.data.rows,{q:S.q,grade:S.grade,status:S.status}),S.sort);
  const find=(k)=>k&&S.data?S.data.rows.find(r=>r.key===k):null;
  const ctxObj=(c)=>c==='f'?S.f:c==='g'?S.g:S.led;
  const msgBox=()=>S.msg?`<div class="hint" id="wmsg">${esc(S.msg)}</div>`:'<div class="hint" id="wmsg"></div>';
  const lock=()=>S.data.startSet?'':'<div class="warn">🔒 حدّد تاريخ بداية الرصيد من «إعدادات» الأول — الصرف والإضافة مقفولين لحد ما يتحدد.</div>';

  // ---------- الأرصدة ----------
  function listHtml(){
    const rows=view(), t=W.totals(rows), shown=rows.slice(0,LIMIT);
    if(!S.data.rows.length) return '<div class="card2"><div class="hint">مفيش مخدومين لسه.</div></div>';
    let h=`<div class="card2" style="text-align:center"><div class="code" style="font-size:2rem">${n(t.balance)}</div><div>إجمالي الرصيد · ${n(t.students)} مخدوم</div>
      <div class="hint">مكسوب ${n(t.earned)} · مضاف ${n(t.added)} · مصروف ${n(t.redeemed)}</div></div>`;
    if(t.review) h+=`<div class="warn">⚠️ ${n(t.review)} مخدوم محتاجين مراجعة (علامة ⚠️ جنب اسمهم).</div>`;
    if(!rows.length) return h+'<div class="card2"><div class="hint">مفيش نتائج مطابقة.</div></div>';
    h+=`<div class="card2">${shown.map(r=>{
      const fl=W.reviewFlags(r).map(x=>`<span class="warn" style="${WARN}">⚠️ ${esc(x)}</span>`).join(' ');
      return `<div class="row" style="align-items:flex-start"><span>👤 ${esc(r.name)}${r.archived?' <span class="hint" style="display:inline">🎓 خريج</span>':''}<div class="hint">${esc(r.grade||'—')}${r.accts>1?` · 👯 ${n(r.accts)} حسابات`:''} · مكسوب ${n(r.earned)} · مضاف ${n(r.added)} · مصروف ${n(r.redeemed)}</div>${fl?`<div>${fl}</div>`:''}</span><span style="text-align:center"><b style="font-size:1.15rem">${n(r.balance)}</b><div class="hint">كوبون</div></span></div>`;
    }).join('')}${rows.length>shown.length?`<div class="hint">معروض أول ${n(LIMIT)} من ${n(rows.length)} — استخدم البحث للتضييق.</div>`:''}</div>`;
    return h;
  }
  function balTab(){
    const d=S.data, gb=(g,l)=>`<button class="btn${S.grade===g?'':' sec'}" style="${SB}" data-a="grade" data-g="${esc(g)}">${esc(l)}</button>`;
    const sb=(s)=>`<button class="btn${S.status===s?'':' sec'}" style="${SB}" data-a="status" data-s="${s}">${W.STATUS[s]}</button>`;
    const so=(s,l)=>`<button class="btn${S.sort===s?'':' sec'}" style="${SB}" data-a="sort" data-s="${s}">${l}</button>`;
    return `${d.startSet?`<div class="hint">الرصيد محسوب من ${esc(d.start)}.</div>`:'<div class="warn">⚠️ تاريخ بداية الرصيد لسه ما اتحددش، فالمكسوب محسوب من أول نتيجة وأرقامه تقديرية. حدّده من «إعدادات» قبل أي صرف.</div>'}
      <div class="card2"><div class="fld"><label for="wq">🔎 بحث بالاسم</label><input id="wq" type="search" value="${esc(S.q)}" autocomplete="off"></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0">${sb('active')}${sb('grad')}${sb('all')}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0">${gb('','كل الصفوف')}${GRADES.map(g=>gb(g,g.replace(' الإعدادي',''))).join('')}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0"><span class="hint" style="align-self:center">ترتيب:</span>${so('balance','الرصيد')}${so('name','الاسم')}${so('earned','المكسوب')}${so('grade','الصف')}</div></div>
      <div id="wl">${listHtml()}</div>
      <div class="card2"><button class="btn sec" data-a="xlsx">📤 تصدير Excel (الظاهر حالياً)</button>${msgBox()}</div>`;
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
    const op=S.op;
    return `<div class="card2"><b>${op.type==='out'?'💸 تأكيد الصرف':'➕ تأكيد الإضافة'}</b>${op.lines.map(l=>`<div class="row"><span>${esc(l)}</span></div>`).join('')}
      <div class="warn">${op.type==='out'?'العملية بتتسجّل في السجل وممكن تتلغي بعد كده بسبب.':'الإضافة بتغيّر الرصيد وبتتسجّل بسببها. راجع الأرقام كويس.'}</div>
      <div style="display:flex;gap:8px;margin-top:8px"><button class="btn" data-a="doop"${S.opBusy?' disabled':''}>${op.type==='out'?'✅ تأكيد الصرف':'✅ تأكيد الإضافة'}</button><button class="btn sec" data-a="cancelop"${S.opBusy?' disabled':''}>↩️ رجوع</button></div></div>${msgBox()}`;
  }

  // ---------- صرف ----------
  function tripHint(){
    const q=W.parseQty(S.f.qty);
    if(S.f.kind!=='trip') return '';
    return W.validTripQty(q)?`${n(q)} كوبون = <b>${n(W.tripValue(q,S.data.rate))}</b> جنيه خصم`:'خصم الرحلة بمضاعفات ١٠٠ فقط.';
  }
  function outTab(){
    if(!S.data.startSet) return lock();
    if(S.op&&S.op.type==='out') return confirmBox();
    const f=S.f, sel=find(f.key);
    let h=`<div class="card2"><b>💸 صرف كوبونات</b><div class="hint">الصرف مش بيتجاوز الرصيد. خصم الرحلة بمضاعفات ١٠٠ (كل ١٠٠ = ${n(S.data.rate)} جنيه).</div>${picker('f')}`;
    if(sel){
      const canTrip=sel.balance>=100, kb=(k,l,dis)=>`<button class="btn${f.kind===k?'':' sec'}" style="${SB}" data-a="kind" data-k="${k}"${dis?' disabled':''}>${l}</button>`;
      h+=`<div class="hint">الرصيد الحالي: <b>${n(sel.balance)}</b> كوبون${W.reviewFlags(sel).length?` <span class="warn" style="${WARN}">⚠️ ${esc(W.reviewFlags(sel).join(' · '))}</span>`:''}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">${kb('gift','🎁 هدية',false)}${kb('trip','🚌 خصم رحلة',!canTrip)}</div>${canTrip?'':'<div class="hint">خصم الرحلة مقفول: الرصيد أقل من ١٠٠.</div>'}
        <div class="fld"><label for="wf-q">الكمية</label>${f.kind==='trip'?`<div style="display:flex;gap:6px;align-items:center"><button class="btn sec" style="${SB}" data-a="qty" data-d="-100">−١٠٠</button><input id="wf-q" type="number" inputmode="numeric" min="100" step="100" value="${esc(f.qty)}" style="flex:1"><button class="btn sec" style="${SB}" data-a="qty" data-d="100">+١٠٠</button></div>`:`<input id="wf-q" type="number" inputmode="numeric" min="1" step="1" value="${esc(f.qty)}">`}</div>
        <div class="hint" id="wf-hint">${tripHint()}</div>
        <div class="fld"><label for="wf-r">${f.kind==='gift'?'اسم الهدية (اختياري)':'ملاحظة (اختياري)'}</label><input id="wf-r" type="text" maxlength="500" value="${esc(f.reason)}" autocomplete="off"></div>
        <button class="btn" data-a="reviewout">متابعة للتأكيد</button>`;
    }
    return h+`</div>${msgBox()}`;
  }

  // ---------- إضافة يدوية ----------
  function inTab(){
    if(!S.data.startSet) return lock();
    if(S.op&&S.op.type==='in') return confirmBox();
    const g=S.g, sel=find(g.key);
    let h=`<div class="card2"><b>➕ إضافة كوبونات يدوياً</b><div class="hint">للتعويض أو تصحيح خطأ في الحساب أو مكافأة. السبب إجباري وبيظهر في السجل.</div>${picker('g')}`;
    if(sel) h+=`<div class="hint">الرصيد الحالي: <b>${n(sel.balance)}</b> كوبون</div>
      <div class="fld"><label for="wg-q">الكمية</label><input id="wg-q" type="number" inputmode="numeric" min="1" step="1" value="${esc(g.qty)}"></div>
      <div class="fld"><label for="wg-r">السبب (إجباري)</label><input id="wg-r" type="text" maxlength="500" value="${esc(g.reason)}" autocomplete="off"></div>
      <button class="btn" data-a="reviewin">متابعة للتأكيد</button>`;
    return h+`</div>${msgBox()}`;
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
      <button class="btn sec" style="${SB}" data-a="ledreload"${L.busy?' disabled':''}>🔄 تحديث السجل</button>${msgBox()}</div>${body}`;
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
      <div class="hint">كل ١٠٠ كوبون = <b>${n(d.rate)}</b> جنيه (الحالي).</div>
      <div class="fld"><label for="wr">جنيه لكل ١٠٠ كوبون</label><input id="wr" type="number" min="1" max="10000" step="any" inputmode="decimal" value="${esc(S.draftRate??d.rate)}"></div>
      <button class="btn" data-a="saverate">💾 حفظ المعدل</button></div>
      ${msgBox()}`;
  }

  function paint(){
    const d=S.data, tb=([t,l])=>`<button class="btn${S.tab===t?'':' sec'}" style="${SB}" data-a="tab" data-t="${t}">${l}</button>`;
    let body;
    if(S.busy&&!d) body='<div class="ph">جارٍ تحميل الأرصدة…</div>';
    else if(!d) body=`<div class="err">${esc(S.err||'تعذّر تحميل الأرصدة.')}</div>`;
    else body=S.tab==='set'?setTab():S.tab==='out'?outTab():S.tab==='in'?inTab():S.tab==='led'?ledTab():balTab();
    root.innerHTML=`<div class="card2"><b>💰 محفظة الكوبونات</b>
      <div class="hint">رصيد كل مخدوم = المكسوب (كوبون لكل إصحاح أول محاولة) + المضاف − المصروف. المخدوم = نفس الاسم بغض النظر عن الصف أو عدد الحسابات.</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">${TABS.map(tb).join('')}<button class="btn sec" style="${SB}" data-a="refresh"${S.busy?' disabled':''}>🔄 تحديث</button></div>
      ${d&&S.err?`<div class="err">${esc(S.err)}</div>`:''}${d?`<div class="hint">آخر تحديث للأرصدة: ${esc(stamp(d.at))}</div>`:''}</div>${body}`;
  }

  // ---------- تحميل ----------
  async function load(){
    S.busy=true; S.err=''; paint();
    try{ S.data=W.parseBalances(await rpc('coupon_balances')); }
    catch(e){ S.err=W.errText(e.status,e.body); if(!S.data) S.data=null; }
    S.busy=false; paint();
  }
  async function loadLedger(more){
    const L=S.led; if(L.busy) return;
    L.busy=true; L.err=''; if(!more){ L.offset=0; } paint();
    try{
      const j=await call(W.ledgerPath({key:L.key,kind:L.kind,dir:L.dir,status:L.status,from:L.from,to:L.to,offset:L.offset}));
      const rows=W.parseLedger(j); L.more=rows.length>W.LEDGER_PAGE; const page=rows.slice(0,W.LEDGER_PAGE);
      L.rows=more?L.rows.concat(page):page; L.offset=L.rows.length; L.loaded=true; L.stale=false;
    }catch(e){ L.err=W.errText(e.status,e.body); if(!more) L.rows=[]; }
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
      S.msg=W.errText(e.status,e.body); paint();
    }
  }
  // تنفيذ عملية (صرف/إضافة/إلغاء): بعدها نعيد تحميل الأرصدة، والسجل يتحمّل عند فتحه
  async function run(fn,body,okMsg,after){
    if(S.opBusy) return; S.opBusy=true; S.msg=''; paint();
    try{ await rpc(fn,body); S.msg=okMsg; after&&after(); S.led.stale=true; S.opBusy=false; await load(); if(S.tab==='led') await loadLedger(false); }
    catch(e){ S.msg=W.errText(e.status,e.body); S.opBusy=false; if(e.body&&/insufficient|would_go_negative|already_voided/.test(String(e.body.message||''))){ S.op=null; await load(); } else paint(); }
  }

  root.onclick=async(e)=>{
    const t=e.target.closest('[data-a]'); if(!t||t.disabled) return; const a=t.dataset.a, D=t.dataset;
    if(a==='tab'){
      S.tab=TABS.some(x=>x[0]===D.t)?D.t:'bal'; S.msg=''; S.confirm=null; S.op=null; S.vd=null; paint();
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
    // صرف
    if(a==='kind'){ S.f.kind=D.k==='trip'?'trip':'gift'; if(S.f.kind==='trip'&&!W.validTripQty(W.parseQty(S.f.qty))) S.f.qty='100'; S.msg=''; paint(); return; }
    if(a==='qty'){ const sel=find(S.f.key); const cur=W.parseQty(S.f.qty), base=Number.isFinite(cur)?Math.floor(cur/100)*100:0, max=sel?Math.floor(sel.balance/100)*100:100;
      S.f.qty=String(Math.max(100,Math.min(max||100,base+Number(D.d)))); paint(); return; }
    if(a==='reviewout'){
      const sel=find(S.f.key); if(!sel) return;
      const c=W.redeemCheck({balance:sel.balance,qty:S.f.qty,kind:S.f.kind,reason:S.f.reason,startSet:S.data.startSet});
      if(!c.ok){ S.msg=c.err; paint(); return; }
      S.msg=''; S.op={type:'out',key:sel.key,qty:c.qty,kind:S.f.kind,reason:c.reason,lines:W.redeemSummary({name:sel.name,grade:sel.grade,qty:c.qty,kind:S.f.kind,reason:c.reason,balance:sel.balance,rate:S.data.rate})}; paint(); return;
    }
    // إضافة يدوية
    if(a==='reviewin'){
      const sel=find(S.g.key); if(!sel) return;
      const c=W.addCheck({qty:S.g.qty,reason:S.g.reason,startSet:S.data.startSet});
      if(!c.ok){ S.msg=c.err; paint(); return; }
      S.msg=''; S.op={type:'in',key:sel.key,qty:c.qty,reason:c.reason,lines:W.addSummary({name:sel.name,grade:sel.grade,qty:c.qty,reason:c.reason,balance:sel.balance})}; paint(); return;
    }
    if(a==='cancelop'){ S.op=null; S.msg=''; paint(); return; }
    if(a==='doop'){
      const op=S.op; if(!op) return;
      if(op.type==='out') await run('redeem_coupons',{p_key:op.key,p_qty:op.qty,p_kind:op.kind,p_reason:op.reason||null},'✅ اتسجّل الصرف',()=>{ S.op=null; S.f={key:'',kind:'gift',qty:'',reason:''}; });
      else await run('add_coupons',{p_key:op.key,p_qty:op.qty,p_reason:op.reason},'✅ اتضافت الكوبونات',()=>{ S.op=null; S.g={key:'',qty:'',reason:''}; });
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
      await run('void_ledger_entry',{p_id:S.vd.id,p_reason:r},'✅ اتلغت العملية',()=>{ S.vd=null; }); return;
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
    else if(id==='wf-q'){ S.f.qty=v; const h=$('#wf-hint'); if(h) h.innerHTML=tripHint(); }
    else if(id==='wf-r') S.f.reason=v;
    else if(id==='wg-q') S.g.qty=v; else if(id==='wg-r') S.g.reason=v;
    else if(id==='wv-r'){ if(S.vd) S.vd.reason=v; }
    else if(id==='wp-f'||id==='wp-g'||id==='wp-l'){ const c=id.slice(3); S.pq[c]=v; const l=$('#wpl-'+c); if(l) l.innerHTML=pickList(c); }
  };
  root.onchange=async(e)=>{
    const id=e.target.id, v=e.target.value;
    if(id==='ws') S.draftStart=v; else if(id==='wr') S.draftRate=v;
    else if(id==='wl-f'||id==='wl-t'){ S.led[id==='wl-f'?'from':'to']=v; await loadLedger(false); }
  };
  await load();
}
