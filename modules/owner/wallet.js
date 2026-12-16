// (v9.546) 💰 محفظة الكوبونات — المالك فقط. المرحلة 1-أ: تبويب «الأرصدة» + «إعدادات» (تاريخ البداية + معدل الرحلة).
// الصرف والإضافة والسجل والتسوية والأرشيف في المراحل 1-ب و1-ج. المنطق في js/wallet.js، والحساب على السيرفر (coupon_balances).
import * as SY from '../../js/sync.js';
import {esc} from '../../js/consts.js';
import {key,n} from '../../js/dates.js';
import {SB} from '../../js/sapi.js';
import * as W from '../../js/wallet.js';
import {GRADES} from '../../js/coupons.js';
import {buildXlsx} from '../../js/xlsx-lite.js';

const LIMIT=300;   // أقصى عدد صفوف بتترسم مرة واحدة (البحث بيضيّق)
const stamp=(t)=>t?new Date(t).toLocaleString('ar-EG',{dateStyle:'medium',timeStyle:'short'}):'—';
async function rpc(name,body){
  const r=await SY.staffApi('/rest/v1/rpc/'+name,{method:'POST',body:body||{}});
  let j=null; try{ j=await r.json(); }catch(e){}
  if(!r.ok){ const e=new Error('HTTP '+r.status); e.status=r.status; e.body=j; throw e; }
  return j;
}
function downloadXlsx(rows,meta){
  const {rows:rr,styles}=W.sheetRows(rows,meta), bytes=buildXlsx({rows:rr,styles,widths:[28,20,10,12,12,12,12],sheetName:'الأرصدة'});
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  const a=document.createElement('a'); a.href=url; a.download=`coupon_balances_${key()}.xlsx`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

export async function mount(el,{role}={}){
  if(role!=='owner'){ el.innerHTML='<div class="ph">هذه الصفحة للمالك فقط.</div>'; return; }
  if(!SY.enabled()){ el.innerHTML='<div class="ph">المزامنة غير مفعّلة (js/config.js فاضي).</div>'; return; }
  const S={tab:'bal',data:null,busy:false,err:'',q:'',grade:'',status:'active',sort:'balance',msg:'',confirm:null};
  const root=document.createElement('div'); root.className='gate'; root.style.maxWidth='720px'; el.replaceChildren(root);
  const $=(s)=>root.querySelector(s);
  const view=()=>W.sortRows(W.filterRows(S.data.rows,{q:S.q,grade:S.grade,status:S.status}),S.sort);

  function listHtml(){
    const rows=view(), t=W.totals(rows), shown=rows.slice(0,LIMIT);
    if(!S.data.rows.length) return '<div class="card2"><div class="hint">مفيش مخدومين لسه.</div></div>';
    let h=`<div class="card2" style="text-align:center"><div class="code" style="font-size:2rem">${n(t.balance)}</div><div>إجمالي الرصيد · ${n(t.students)} مخدوم</div>
      <div class="hint">مكسوب ${n(t.earned)} · مضاف ${n(t.added)} · مصروف ${n(t.redeemed)}</div></div>`;
    if(t.review) h+=`<div class="warn">⚠️ ${n(t.review)} مخدوم محتاجين مراجعة (علامة ⚠️ جنب اسمهم).</div>`;
    if(!rows.length) return h+'<div class="card2"><div class="hint">مفيش نتائج مطابقة.</div></div>';
    h+=`<div class="card2">${shown.map(r=>{
      const fl=W.reviewFlags(r).map(x=>`<span class="warn" style="display:inline;padding:1px 6px;font-size:.75rem">⚠️ ${esc(x)}</span>`).join(' ');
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
      <div class="card2"><button class="btn sec" data-a="xlsx">📤 تصدير Excel (الظاهر حالياً)</button><div class="hint" id="wmsg">${esc(S.msg)}</div></div>`;
  }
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
      <div class="hint" id="wmsg">${esc(S.msg)}</div>`;
  }
  function paint(){
    const d=S.data, tb=(t,l)=>`<button class="btn${S.tab===t?'':' sec'}" style="${SB}" data-a="tab" data-t="${t}">${l}</button>`;
    let body;
    if(S.busy&&!d) body='<div class="ph">جارٍ تحميل الأرصدة…</div>';
    else if(!d) body=`<div class="err">${esc(S.err||'تعذّر تحميل الأرصدة.')}</div>`;
    else body=S.tab==='set'?setTab():balTab();
    root.innerHTML=`<div class="card2"><b>💰 محفظة الكوبونات</b>
      <div class="hint">رصيد كل مخدوم = المكسوب (كوبون لكل إصحاح أول محاولة) + المضاف − المصروف. المخدوم = نفس الاسم بغض النظر عن الصف أو عدد الحسابات.</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">${tb('bal','📊 الأرصدة')}${tb('set','⚙️ إعدادات')}<button class="btn sec" style="${SB}" data-a="refresh"${S.busy?' disabled':''}>🔄 تحديث</button></div>
      ${d&&S.err?`<div class="err">${esc(S.err)}</div>`:''}${d?`<div class="hint">آخر تحديث: ${esc(stamp(d.at))}</div>`:''}</div>${body}`;
  }
  async function load(){
    S.busy=true; S.err=''; paint();
    try{ S.data=W.parseBalances(await rpc('coupon_balances')); }
    catch(e){ S.err=W.errText(e.status,e.body); if(!S.data) S.data=null; }
    S.busy=false; paint();
  }
  async function save(name,body,okMsg){
    S.msg=''; S.err='';
    try{
      const j=await rpc(name,body);
      S.msg=okMsg; S.confirm=null; S.draftStart=undefined; S.draftRate=undefined;
      if(j&&S.data){ S.data.start=typeof j.start==='string'?j.start:''; S.data.startSet=!!S.data.start; const r=Number(j.rate); if(r>0) S.data.rate=r; }
      await load();   // الأرصدة بتتغيّر مع التاريخ، فنعيد التحميل (والرسالة بتفضل)
    }catch(e){
      if(e.body&&/confirm_required/.test(String(e.body.message||''))){ S.confirm={type:'start',value:body.p_date}; paint(); return; }
      S.msg=W.errText(e.status,e.body); paint();
    }
  }
  root.onclick=async(e)=>{
    const t=e.target.closest('[data-a]'); if(!t||t.disabled) return; const a=t.dataset.a;
    if(a==='tab'){ S.tab=t.dataset.t==='set'?'set':'bal'; S.msg=''; S.confirm=null; paint(); return; }
    if(a==='refresh'){ await load(); return; }
    if(!S.data) return;
    if(a==='grade'){ S.grade=GRADES.includes(t.dataset.g)?t.dataset.g:''; paint(); return; }
    if(a==='status'){ S.status=['active','grad','all'].includes(t.dataset.s)?t.dataset.s:'active'; paint(); return; }
    if(a==='sort'){ S.sort=['balance','name','earned','grade'].includes(t.dataset.s)?t.dataset.s:'balance'; paint(); return; }
    if(a==='xlsx'){ try{ const rows=view(); if(!rows.length){ S.msg='مفيش صفوف للتصدير.'; paint(); return; } downloadXlsx(rows,{start:S.data.start}); S.msg='✅ جارٍ تنزيل ملف Excel'; }catch(x){ console.error('[wallet] xlsx',x); S.msg='تعذّر إنشاء الملف.'; } const m=$('#wmsg'); if(m) m.textContent=S.msg; return; }
    if(a==='savestart'){
      const v=S.draftStart??S.data.start;
      if(!W.validStart(v,key())){ S.msg='اختر تاريخ صحيح (مش في المستقبل).'; paint(); return; }
      if(S.data.startSet&&v===S.data.start){ S.msg='ده نفس التاريخ المحفوظ.'; paint(); return; }
      if(S.data.startSet){ S.confirm={type:'start',value:v}; S.msg=''; paint(); return; }   // تأكيد قبل التغيير (والسيرفر بيطلبه برضه)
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
  root.oninput=(e)=>{
    if(e.target.id==='ws') S.draftStart=e.target.value; else if(e.target.id==='wr') S.draftRate=e.target.value;
    if(e.target.id==='wq'){ S.q=e.target.value; const l=$('#wl'); if(l) l.innerHTML=listHtml(); }   // بنحدّث القائمة بس عشان الكيبورد ما يقفلش
  };
  root.onchange=(e)=>{
    if(e.target.id==='ws') S.draftStart=e.target.value;
    else if(e.target.id==='wr') S.draftRate=e.target.value;
  };
  await load();
}
