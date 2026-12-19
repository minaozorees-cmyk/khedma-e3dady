// (v9.551) 🎁 كوبونات المعرض — شاشة المالك: اختيار ← معاينة ← إصدار نهائي (خصم) ← طباعة/PDF + سجل الإصدارات.
// المنطق والتصميم في js/paper-coupons.js، والخصم/الكود/الرقم التسلسلي على السيرفر (paper_preview / paper_issue / paper_reprint / paper_batches).
// الشاشة بتحتفظ بحالتها بين رسمات المحفظة: createFair بيرجّع {el, refresh}.
import {esc} from '../../js/consts.js';
import {SB} from '../../js/sapi.js';
import {key} from '../../js/dates.js';
import {normName} from '../../js/auth.js';
import {GRADES} from '../../js/coupons.js';
import * as P from '../../js/paper-coupons.js';

const BG=new URL('../../img/coupon-bg.webp',import.meta.url).href;
const STAMP=new URL('../../img/coupon-stamp.png',import.meta.url).href;   // (v9.551.3) ختم الكنيسة في رأس الكوبون
const n=P.num;
const stamp=(t)=>t?new Date(t).toLocaleString('ar-EG-u-nu-latn',{dateStyle:'medium',timeStyle:'short'}):'—';
const collator=new Intl.Collator('ar');
const rank=(g)=>{ const i=GRADES.indexOf(g); return i<0?99:i; };

async function printHtml(html){
  const id='fp'; document.getElementById(id)?.remove(); document.getElementById(id+'-css')?.remove();
  const css=document.createElement('style'); css.id=id+'-css'; css.textContent=P.printCss(id);
  const box=document.createElement('div'); box.id=id; box.innerHTML=html;
  document.head.appendChild(css); document.body.appendChild(box);
  for(const u of [BG,STAMP]){ try{ const im=new Image(); im.src=u; await im.decode(); }catch(e){} }   // الخلفية والختم لازم يتحمّلوا قبل الطباعة
  try{ if(document.fonts&&document.fonts.ready) await document.fonts.ready; }catch(e){}
  const clean=()=>{ removeEventListener('afterprint',clean); box.remove(); css.remove(); };
  addEventListener('afterprint',clean); setTimeout(()=>window.print(),120);
}

export function createFair({rpc,getData,onChanged,errText}){
  const el=document.createElement('div');
  const S={step:'sel',sel:null,q:'',grade:'',gender:'',res:null,reprint:false,busy:false,err:'',msg:'',emerg:true,askIssue:false,conf:'',
    hist:{rows:[],loaded:false,busy:false,err:''},vd:null};

  const eligibleOf=(d)=>P.partition(d.rows,P.SQ);
  function ensureSel(d){
    const {eligible}=eligibleOf(d), ok=new Set(eligible.map(r=>r.key));
    if(S.sel===null) S.sel=new Set(ok); else for(const k of [...S.sel]) if(!ok.has(k)) S.sel.delete(k);
    return eligible;
  }
  const visibleOf=(eligible)=>{
    const q=normName(S.q||'');
    return eligible.filter(r=>P.matchGrade(r,S.grade)&&P.matchGender(r,S.gender)&&(!q||normName(r.name).includes(q)))
      .sort((a,b)=>rank(a.grade)-rank(b.grade)||collator.compare(a.name,b.name));
  };

  // ---------- اختيار ----------
  // (v9.551.6) المحددين فعلياً = المحددين × فلتر الصف × فلتر النوع (نفس اللي بيتبعت للمعاينة والإصدار).
  // الفلاتر ما بتمسحش من S.sel، فالاختيارات القديمة بترجع لما الفلتر يرجع «الكل».
  const chosenOf=(eligible)=>eligible.filter(r=>S.sel.has(r.key)&&P.matchGrade(r,S.grade)&&P.matchGender(r,S.gender));
  const GF=[['','الكل'],['boys','👦 ولد'],['girls','👧 بنت']];
  function sumHtml(eligible){
    const chosen=chosenOf(eligible), T=P.selTotals(chosen);
    const fl=P.filterLabel(S.grade,S.gender), hid=eligible.filter(r=>S.sel.has(r.key)).length-chosen.length;
    return `${fl?`<span class="hint" style="display:inline">${esc(fl)} — </span>`:''}<b>${n(T.students)}</b> مخدوم · <b>${n(T.squares)}</b> مربع · <b>${n(T.value)}</b> كوبون<span class="hint" style="display:inline"> (الباقي ${n(T.rest)} يفضل في التطبيق)</span>${hid>0?`<div class="hint">ℹ️ ${n(hid)} محدد مخفي بالفلتر ومش داخل في الإصدار.</div>`:''}`;
  }
  function listHtml(eligible){
    const vis=visibleOf(eligible);
    if(!vis.length) return '<div class="hint">مفيش مخدومين مطابقين.</div>';
    return vis.map(r=>`<label class="row" style="align-items:center;gap:8px;cursor:pointer"><span style="display:flex;align-items:center;gap:8px"><input type="checkbox" data-fk="${esc(r.key)}"${S.sel.has(r.key)?' checked':''}><span><b>${esc(r.name)}</b><div class="hint">${esc(r.grade||'—')} · رصيد ${n(r.balance)}</div></span></span><span style="white-space:nowrap">${n(r.squares)} مربع · <b>${n(r.value)}</b></span></label>`).join('');
  }
  function histHtml(){
    const H=S.hist;
    let body;
    if(H.busy&&!H.rows.length) body='<div class="ph">جارٍ تحميل السجل…</div>';
    else if(H.err) body=`<div class="err">${esc(H.err)}</div>`;
    else if(!H.rows.length) body='<div class="hint">مفيش إصدارات لسه.</div>';
    else body=H.rows.map(b=>{
      const gone=b.active_students===0;
      let h=`<div class="row" style="align-items:flex-start${gone?';opacity:.6':''}"><span>📦 <b>${esc(stamp(b.created_at))}</b><div class="hint">${n(b.students)} مخدوم · ${n(b.total)} كوبون${b.active_students!==b.students&&!gone?` · الفعّال ${n(b.active_students)} (${n(b.active_total)})`:''}</div>${gone?`<div class="warn" style="display:inline;padding:1px 6px;font-size:.75rem">↩️ ملغاة</div>`:''}</span><span style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sec" style="${SB}" data-fa="reprint" data-id="${esc(b.batch_id)}"${S.busy?' disabled':''}>🖨️ إعادة طباعة</button>${gone?'':`<button class="btn sec" style="${SB}" data-fa="vopen" data-id="${esc(b.batch_id)}"${S.busy?' disabled':''}>↩️ إلغاء</button>`}</span></div>`;
      if(S.vd&&S.vd.id===b.batch_id) h+=`<div class="card2"><b>↩️ إلغاء دفعة المعرض</b><div class="hint">هيتلغي خصم كل المخدومين الفعّالين في الدفعة (${n(b.active_students)} مخدوم، ${n(b.active_total)} كوبون) وكوبوناتهم هترجع لأرصدتهم، والكوبونات الورقية اللي اتطبعت تبقى «ملغية» (ما تتقبلش). نهائي.</div>
        <div class="fld"><label for="fa-vr">السبب (إجباري)</label><input id="fa-vr" type="text" maxlength="500" value="${esc(S.vd.reason)}" autocomplete="off"></div>
        <div style="display:flex;gap:8px"><button class="btn" data-fa="vgo"${S.busy?' disabled':''}>تأكيد الإلغاء</button><button class="btn sec" data-fa="vno"${S.busy?' disabled':''}>رجوع</button></div></div>`;
      return h;
    }).join('');
    return `<div class="card2"><b>📜 سجل إصدارات المعرض</b><div class="hint">آخر 30 دفعة. إعادة الطباعة بنفس الأرقام ومن غير أي خصم.</div>${body}<button class="btn sec" style="${SB}" data-fa="hrefresh"${S.busy?' disabled':''}>🔄 تحديث السجل</button></div>`;
  }
  function selView(d){
    const eligible=ensureSel(d), {excluded}=eligibleOf(d);
    const grc=P.gradeCounts(eligible,GRADES);
    const tb=(g,l,c)=>`<button class="btn${S.grade===g?'':' sec'}" style="${SB}" data-fa="grade" data-g="${esc(g)}">${esc(l)} (${n(c)})</button>`;
    const grHint=grc.unknown?`<div class="hint">ℹ️ ${n(grc.unknown)} مخدوم صفه غير محدد: بيظهروا في «الكل» بس، ومش بيدخلوا في «أولى» ولا «ثانية» ولا «ثالثة».</div>`:'';
    const gc=P.genderCounts(eligible), gcn={'':gc.all,boys:gc.boys,girls:gc.girls};
    const gb=GF.map(([g,l])=>`<button class="btn${S.gender===g?'':' sec'}" style="${SB}" data-fa="gender" data-g="${g}">${l} (${n(gcn[g])})</button>`).join('');
    const gHint=gc.unknown?`<div class="hint">ℹ️ ${n(gc.unknown)} مخدوم من غير جنس مسجّل: بيظهروا في «الكل» بس، ومش بيدخلوا في «ولد» ولا «بنت».</div>`:'';
    const lock=d.startSet?'':'<div class="warn">🔒 حدّد تاريخ بداية الرصيد من «إعدادات» الأول — الإصدار مقفول لحد ما يتحدد.</div>';
    const ex=excluded.length?`<details class="card2"><summary><b>مستبعدين (${n(excluded.length)})</b></summary>${excluded.sort((a,b)=>collator.compare(a.row.name,b.row.name)).slice(0,300).map(x=>`<div class="row"><span>${esc(x.row.name)}<div class="hint">${esc(x.row.grade||'—')} · رصيد ${n(x.row.balance)}</div></span><span class="hint">${esc(P.REASONS[x.reason]||x.reason)}</span></div>`).join('')}</details>`:'';
    return `<div class="card2"><b>🎁 كوبونات المعرض</b>
      <div class="hint">كل ${P.SQ} كوبون = مربع واحد على الورقة، والباقي الأقل من ${P.SQ} يفضل في التطبيق. المخدوم اللي رصيده صفر أو أقل من مربع مستبعد تلقائياً. ٣ كوبونات في صفحة A4.</div>${lock}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0"><span class="hint" style="margin:0;align-self:center">الصف:</span>${tb('','الكل',grc.all)}${GRADES.map(g=>tb(g,P.gradeShort(g),grc.by[g])).join('')}</div>${grHint}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0;align-items:center"><span class="hint" style="margin:0">النوع:</span>${gb}</div>${gHint}
      <div class="fld"><label for="fa-q">بحث بالاسم</label><input id="fa-q" type="text" value="${esc(S.q)}" autocomplete="off"></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0"><button class="btn sec" style="${SB}" data-fa="all">☑️ تحديد الظاهر</button><button class="btn sec" style="${SB}" data-fa="none">⬜ إلغاء الظاهر</button></div>
      <div id="fa-sum" class="card2">${sumHtml(eligible)}</div>
      <label class="row" style="justify-content:flex-start;gap:8px;cursor:pointer"><input type="checkbox" data-fa="emerg"${S.emerg?' checked':''}> ضمّ ${P.EMERGENCY} كوبونات طوارئ فاضية (اسم وقيمة بخط اليد، من غير خصم)</label>
      ${S.err?`<div class="err">${esc(S.err)}</div>`:''}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn" data-fa="preview"${S.busy||!d.startSet?' disabled':''}>👁️ معاينة</button><button class="btn sec" data-fa="test">🧪 تجربة طباعة (٣ كوبونات وهمية)</button></div></div>
      <div class="card2"><div id="fa-list">${listHtml(eligible)}</div></div>${ex}${histHtml()}`;
  }

  // ---------- معاينة / تم ----------
  function itemsHtml(R){
    return `<details class="card2"><summary><b>تفاصيل (${n(R.items.length)} مخدوم)</b></summary>${R.items.map(it=>`<div class="row"><span><b>${esc(it.name)}</b>${it.voided?' <span class="warn" style="display:inline;padding:1px 6px;font-size:.75rem">ملغي</span>':''}<div class="hint"><bdi dir="ltr">${esc(it.code)}</bdi> · ${esc(it.grade||'—')} · ${n(it.squares)} مربع${it.parts.length>1?' · '+it.parts.length+' كوبونات':''}</div></span><b>${n(it.value)}</b></div>`).join('')}</details>`;
  }
  function skippedHtml(R){
    if(!R.skipped.length) return '';
    return `<div class="warn">اتستبعد من السيرفر (${n(R.skipped.length)}):<br>${R.skipped.map(x=>`${esc(x.name)} — ${esc(P.REASONS[x.reason]||x.reason)}`).join('<br>')}</div>`;
  }
  function prevView(){
    const R=S.res, coupons=P.couponsOf(R.items,R.sq).length, pages=Math.ceil(coupons/P.PER_PAGE);
    const need=String(R.students), okc=S.conf.trim()===need;
    return `<div class="card2"><b>👁️ معاينة — لسه ما اتخصمش حاجة</b>
      <div class="hint">الأرقام طازة من السيرفر. الإصدار النهائي بيخصم من الأرصدة وبيحجز الأكواد والأرقام التسلسلية.</div>
      <div class="card2"><b>${n(R.students)}</b> مخدوم · <b>${n(R.squares)}</b> مربع · <b>${n(R.total)}</b> كوبون · ${n(coupons)} كوبون ورقي (${n(pages)} صفحة)</div>
      ${skippedHtml(R)}${itemsHtml(R)}${S.err?`<div class="err">${esc(S.err)}</div>`:''}
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sec" data-fa="pprint">🖨️ طباعة المعاينة (بعلامة «معاينة»)</button><button class="btn" data-fa="iopen"${S.busy||!R.students?' disabled':''}>✅ إصدار نهائي</button><button class="btn sec" data-fa="back"${S.busy?' disabled':''}>↩️ رجوع</button></div></div>
      ${S.askIssue?`<div class="card2"><b>تأكيد الإصدار النهائي</b><div class="hint">هيتخصم ${n(R.total)} كوبون من ${n(R.students)} مخدوم دلوقتي. اكتب عدد المخدومين (<b>${need}</b>) للتأكيد.</div>
        <div class="fld"><label for="fa-conf">العدد</label><input id="fa-conf" type="text" inputmode="numeric" value="${esc(S.conf)}" autocomplete="off"></div>
        <button class="btn" id="fa-igo" data-fa="igo"${okc&&!S.busy?'':' disabled'}>✅ تأكيد وإصدار</button></div>`:''}`;
  }
  function doneView(){
    const R=S.res, coupons=P.couponsOf(R.items,R.sq).length;
    return `<div class="card2"><b>${S.reprint?'🖨️ إعادة طباعة (من غير خصم)':'✅ تم الإصدار والخصم'}</b>
      ${R.voided?'<div class="warn">↩️ الدفعة دي ملغية بالكامل: الكوبونات هتتطبع بعلامة «ملغي».</div>':''}
      <div class="card2"><b>${n(R.students)}</b> مخدوم · <b>${n(R.squares)}</b> مربع · <b>${n(R.total)}</b> كوبون · ${n(coupons)} كوبون ورقي${R.date?' · '+esc(R.date):''}</div>
      ${S.msg?`<div class="hint">${esc(S.msg)}</div>`:''}${skippedHtml(R)}${itemsHtml(R)}
      <label class="row" style="justify-content:flex-start;gap:8px;cursor:pointer"><input type="checkbox" data-fa="emerg"${S.emerg?' checked':''}> ضمّ ${P.EMERGENCY} كوبونات طوارئ فاضية للكوبونات</label>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-fa="dprint" data-m="all">🖨️ الكل (PDF واحد)</button><button class="btn sec" data-fa="dprint" data-m="coupons">🎟️ الكوبونات</button><button class="btn sec" data-fa="dprint" data-m="sheets">📋 الكشوف والجرد</button></div>
      <div class="hint">من نافذة الطباعة اختار «حفظ كـ PDF» أو الطابعة. الصفحات A4 بدون هوامش، وفعّل «الرسومات والخلفيات» لو ظهرت.</div>
      <button class="btn sec" data-fa="back" style="margin-top:8px">↩️ رجوع للقائمة</button></div>`;
  }

  function render(){
    const d=getData();
    if(!d){ el.innerHTML='<div class="ph">جارٍ تحميل الأرصدة…</div>'; return; }
    el.innerHTML=S.step==='prev'&&S.res?prevView():S.step==='done'&&S.res?doneView():selView(d);
    if(S.step==='sel'&&!S.hist.loaded&&!S.hist.busy) loadHist();
  }
  async function loadHist(){
    const H=S.hist; if(H.busy) return; H.busy=true; H.err=''; 
    try{
      const j=await rpc('paper_batches');
      H.rows=(Array.isArray(j)?j:[]).filter(b=>b&&b.batch_id).map(b=>({batch_id:String(b.batch_id),created_at:b.created_at,students:Number(b.students)||0,total:Number(b.total)||0,active_students:Number(b.active_students)||0,active_total:Number(b.active_total)||0}));
      H.loaded=true;
    }catch(e){ H.err=errText(e); H.loaded=true; }
    H.busy=false; if(S.step==='sel') render();
  }
  async function run(fn){
    if(S.busy) return; S.busy=true; S.err=''; render();
    try{ await fn(); }catch(e){ S.err=errText(e); }
    S.busy=false; render();
  }
  const docOf=(R,mode,mark)=>P.buildDoc({items:R.items,sq:R.sq,date:R.date||key(),bg:BG,stamp:STAMP,mode,mark:mark||(R.voided?'ملغي':''),emergency:S.emerg,batchId:R.batchId,noRest:S.reprint});

  el.addEventListener('click',async(ev)=>{
    const b=ev.target.closest('[data-fa]'); if(!b||b.tagName==='INPUT') return;
    const a=b.dataset.fa;
    if(a==='grade'){ S.grade=P.normGradeFilter(b.dataset.g||'',GRADES); render(); return; }
    if(a==='gender'){ S.gender=P.normGenderFilter(b.dataset.g||''); render(); return; }
    if(a==='all'||a==='none'){
      const d=getData(); if(!d) return;
      for(const r of visibleOf(ensureSel(d))){ if(a==='all') S.sel.add(r.key); else S.sel.delete(r.key); }
      render(); return;
    }
    if(a==='test'){ printHtml(P.couponPages(P.testCoupons(),{bg:BG,stamp:STAMP,date:key(),sq:P.SQ,mark:'تجربة'})); return; }
    if(a==='preview'){
      const d=getData(); if(!d) return;
      const keys=chosenOf(ensureSel(d)).map(r=>r.key); if(!keys.length){ S.err='اختار مخدوم واحد على الأقل.'; render(); return; }
      await run(async()=>{ S.res=P.parseIssue(await rpc('paper_preview',{p_keys:keys,p_sq:P.SQ})); S.res.date=key(); S.step='prev'; S.askIssue=false; S.conf=''; S.reprint=false; S.msg=''; });
      return;
    }
    if(a==='back'){ S.step='sel'; S.res=null; S.askIssue=false; S.conf=''; S.err=''; S.msg=''; S.hist.loaded=false; render(); return; }
    if(a==='pprint'){ printHtml(docOf(S.res,'all','معاينة — غير صالح')); return; }
    if(a==='iopen'){ S.askIssue=true; S.conf=''; render(); el.querySelector('#fa-conf')?.focus(); return; }
    if(a==='igo'){
      const R=S.res; if(!R||S.conf.trim()!==String(R.students)) return;
      await run(async()=>{
        const j=P.parseIssue(await rpc('paper_issue',{p_keys:R.items.map(x=>x.key),p_sq:R.sq,p_label:null}));
        S.res=j; S.step='done'; S.reprint=false; S.askIssue=false; S.conf=''; S.sel=null; S.hist.loaded=false;
        S.msg='اتخصمت الكوبونات واتحجزت الأرقام. اطبع دلوقتي، ولو قفلت الصفحة ارجع من «سجل الإصدارات» وأعد الطباعة بنفس الأرقام.';
        try{ await onChanged(); }catch(e){}
      });
      return;
    }
    if(a==='dprint'){ printHtml(docOf(S.res,b.dataset.m||'all')); return; }
    if(a==='reprint'){
      await run(async()=>{ S.res=P.parseIssue(await rpc('paper_reprint',{p_batch:b.dataset.id})); S.step='done'; S.reprint=true; S.msg=''; });
      return;
    }
    if(a==='vopen'){ S.vd={id:b.dataset.id,reason:''}; render(); return; }
    if(a==='vno'){ S.vd=null; render(); return; }
    if(a==='vgo'){
      const reason=(el.querySelector('#fa-vr')?.value||'').trim(); if(S.vd) S.vd.reason=reason;
      if(!reason){ S.err='اكتب سبب الإلغاء.'; render(); return; }
      await run(async()=>{ await rpc('void_batch',{p_batch:S.vd.id,p_reason:reason}); S.vd=null; S.hist.loaded=false; try{ await onChanged(); }catch(e){} });
      return;
    }
    if(a==='hrefresh'){ S.hist.loaded=false; render(); return; }
  });
  el.addEventListener('change',(ev)=>{
    const t=ev.target; if(!(t instanceof HTMLInputElement)) return;
    if(t.dataset.fk){
      if(t.checked) S.sel.add(t.dataset.fk); else S.sel.delete(t.dataset.fk);
      const d=getData(), s=el.querySelector('#fa-sum'); if(d&&s) s.innerHTML=sumHtml(ensureSel(d));
    }else if(t.dataset.fa==='emerg') S.emerg=t.checked;
  });
  el.addEventListener('input',(ev)=>{
    const t=ev.target; if(!(t instanceof HTMLInputElement)) return;
    if(t.id==='fa-q'){ S.q=t.value; const d=getData(), l=el.querySelector('#fa-list'); if(d&&l) l.innerHTML=listHtml(ensureSel(d)); }
    else if(t.id==='fa-conf'){ S.conf=t.value.replace(/[٠-٩]/g,(c)=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)); const g=el.querySelector('#fa-igo'); if(g) g.disabled=S.busy||!S.res||S.conf.trim()!==String(S.res.students); }
    else if(t.id==='fa-vr'&&S.vd) S.vd.reason=t.value;
  });

  return {el,refresh:render};
}
