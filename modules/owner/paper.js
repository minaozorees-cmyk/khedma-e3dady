// (v9.551) 🎁 كوبونات المعرض — شاشة المالك: اختيار ← معاينة ← إصدار نهائي (خصم) ← طباعة/PDF + سجل الإصدارات.
// المنطق والتصميم في js/paper-coupons.js، والخصم/الكود/الرقم التسلسلي على السيرفر (paper_preview / paper_issue / paper_reprint / paper_batches).
// الشاشة بتحتفظ بحالتها بين رسمات المحفظة: createFair بيرجّع {el, refresh}.
import {esc} from '../../js/consts.js';
import {SB} from '../../js/sapi.js';
import {key} from '../../js/dates.js';
import {normName} from '../../js/auth.js';
import {GRADES} from '../../js/coupons.js';
import {parseBalances} from '../../js/wallet.js';   // (v9.551.7) أرصدة طازة قبل إصدار الأحمر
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
  const S={step:'sel',sel:null,q:'',grade:'',gender:'',res:null,resRed:null,red:true,redPending:null,redErr:'',redNote:'',reprint:false,busy:false,err:'',msg:'',emerg:true,askIssue:false,conf:'',
    hist:{rows:[],loaded:false,busy:false,err:''},vd:null};

  const eligibleOf=(d)=>P.partitionAll(d.rows);   // (v9.551.7) أبيض (≥100) أو أحمر (باقي ≥10)
  // عدد المخدومين المختلفين في النتيجة (أبيض أو أحمر) = رقم التأكيد
  const unionN=()=>new Set([...(S.res?S.res.items:[]),...(S.resRed?S.resRed.items:[])].map(x=>x.key)).size;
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
    const chosen=chosenOf(eligible), T=P.selTotalsAll(chosen,S.red), TR=P.selTotalsAll(chosen,true), w=T.white, r=TR.red;
    const fl=P.filterLabel(S.grade,S.gender), hid=eligible.filter(r=>S.sel.has(r.key)).length-chosen.length;
    return `${fl?`<span class="hint" style="display:inline">${esc(fl)} — </span>`:''}<b>${n(T.students)}</b> مخدوم في الإصدار
      <div>⚪ أبيض: <b>${n(w.students)}</b> مخدوم · <b>${n(w.squares)}</b> مربع · <b>${n(w.value)}</b> كوبون</div>
      <div class="card2" style="border:1px solid #b0361a${S.red?'':';opacity:.6'}"><b>🔴 كوبون أحمر (10-99، أو أي باقي &lt; 100) — ${n(r.students)} مخدوم · إجمالي ${n(r.value)} كوبون</b>${S.red?'':' <span class="hint" style="display:inline">(غير مضموم)</span>'}<div class="hint"><bdi dir="ltr">${esc(P.countsText(r.counts))}</bdi></div></div>
      <span class="hint" style="display:inline">(الباقي ${n(T.rest)} يفضل في التطبيق)</span>${hid>0?`<div class="hint">ℹ️ ${n(hid)} محدد مخفي بالفلتر ومش داخل في الإصدار.</div>`:''}`;
  }
  function listHtml(eligible){
    const vis=visibleOf(eligible);
    if(!vis.length) return '<div class="hint">مفيش مخدومين مطابقين.</div>';
    return vis.map(r=>`<label class="row" style="align-items:center;gap:8px;cursor:pointer"><span style="display:flex;align-items:center;gap:8px"><input type="checkbox" data-fk="${esc(r.key)}"${S.sel.has(r.key)?' checked':''}><span><b>${esc(r.name)}</b><div class="hint">${esc(r.grade||'—')} · رصيد ${n(r.balance)}${r.rest>0?` · يفضل ${n(r.rest)}`:''}</div></span></span><span style="white-space:nowrap;text-align:left">${[r.squares>0?`${n(r.squares)} مربع · <b>${n(r.value)}</b>`:'',r.redValue>0?`🔴 <b>${n(r.redValue)}</b> <bdi dir="ltr">(${P.denomText(r.redValue)})</bdi>${S.red?'':' — مش مضموم'}`:''].filter(Boolean).join('<br>')||'—'}</span></label>`).join('');
  }
  function histHtml(){
    const H=S.hist;
    let body;
    if(H.busy&&!H.rows.length) body='<div class="ph">جارٍ تحميل السجل…</div>';
    else if(H.err) body=`<div class="err">${esc(H.err)}</div>`;
    else if(!H.rows.length) body='<div class="hint">مفيش إصدارات لسه.</div>';
    else body=H.rows.map(b=>{
      const gone=b.active_students===0;
      let h=`<div class="row" style="align-items:flex-start${gone?';opacity:.6':''}"><span>${b.red?'🔴':'📦'} <b>${esc(stamp(b.created_at))}</b><div class="hint">${n(b.students)} مخدوم · ${n(b.total)} كوبون${b.red?' · 🔴 أحمر':''}${b.active_students!==b.students&&!gone?` · الفعّال ${n(b.active_students)} (${n(b.active_total)})`:''}</div>${gone?`<div class="warn" style="display:inline;padding:1px 6px;font-size:.75rem">↩️ ملغاة</div>`:''}</span><span style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sec" style="${SB}" data-fa="reprint" data-id="${esc(b.batch_id)}"${S.busy?' disabled':''}>🖨️ إعادة طباعة</button>${gone?'':`<button class="btn sec" style="${SB}" data-fa="vopen" data-id="${esc(b.batch_id)}"${S.busy?' disabled':''}>↩️ إلغاء</button>`}</span></div>`;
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
      <div class="hint">كل ${P.SQ} كوبون = مربع واحد على الورقة (كوبون أبيض). والباقي الأقل من ${P.SQ} (لو ${P.RED_MIN} فأكتر) بيتصدر <b>كوبون أحمر</b> بفئات 50/30/20/10 يتصرف في المعرض بس، والأقل من ${P.RED_MIN} يفضل في التطبيق. المخدوم اللي رصيده صفر أو أقل من ${P.RED_MIN} مستبعد تلقائياً. ٣ كوبونات في صفحة A4.</div>${lock}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0"><span class="hint" style="margin:0;align-self:center">الصف:</span>${tb('','الكل',grc.all)}${GRADES.map(g=>tb(g,P.gradeShort(g),grc.by[g])).join('')}</div>${grHint}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0;align-items:center"><span class="hint" style="margin:0">النوع:</span>${gb}</div>${gHint}
      <div class="fld"><label for="fa-q">بحث بالاسم</label><input id="fa-q" type="text" value="${esc(S.q)}" autocomplete="off"></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0"><button class="btn sec" style="${SB}" data-fa="all">☑️ تحديد الظاهر</button><button class="btn sec" style="${SB}" data-fa="none">⬜ إلغاء الظاهر</button></div>
      <div id="fa-sum" class="card2">${sumHtml(eligible)}</div>
      <label class="row" style="justify-content:flex-start;gap:8px;cursor:pointer"><input type="checkbox" data-fa="red"${S.red?' checked':''}> 🔴 ضمّ الأحمر (الباقي بعد الأبيض، من ${P.RED_MIN} لـ ${P.SQ-P.RED_SQ})</label>
      <label class="row" style="justify-content:flex-start;gap:8px;cursor:pointer"><input type="checkbox" data-fa="emerg"${S.emerg?' checked':''}> ضمّ ${P.EMERGENCY} كوبونات طوارئ فاضية (اسم وقيمة بخط اليد، من غير خصم)</label>
      ${S.err?`<div class="err">${esc(S.err)}</div>`:''}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn" data-fa="preview"${S.busy||!d.startSet?' disabled':''}>👁️ معاينة</button><button class="btn sec" data-fa="test">🧪 تجربة طباعة (٣ بيضا + ٢ حمرا وهمية)</button></div></div>
      <div class="card2"><div id="fa-list">${listHtml(eligible)}</div></div>${ex}${histHtml()}`;
  }

  // ---------- معاينة / تم ----------
  function itemsHtml(R){
    if(!R||!R.items.length) return '';
    return `<details class="card2"><summary><b>${R.red?'🔴 تفاصيل الأحمر':'تفاصيل'} (${n(R.items.length)} مخدوم)</b></summary>${R.items.map(it=>`<div class="row"><span><b>${esc(it.name)}</b>${it.voided?' <span class="warn" style="display:inline;padding:1px 6px;font-size:.75rem">ملغي</span>':''}<div class="hint"><bdi dir="ltr">${esc(it.code)}</bdi> · ${esc(it.grade||'—')} · ${R.red?'🔴 <bdi dir="ltr">'+P.denomText(it.value)+'</bdi>':n(it.squares)+' مربع'}${it.parts.length>1?' · '+it.parts.length+' كوبونات':''}</div></span><b>${n(it.value)}</b></div>`).join('')}</details>`;
  }
  function skippedHtml(R){
    if(!R||!R.skipped.length) return '';
    return `<div class="warn">اتستبعد من السيرفر (${n(R.skipped.length)}):<br>${R.skipped.map(x=>`${esc(x.name)} — ${esc(P.REASONS[x.reason]||x.reason)}`).join('<br>')}</div>`;
  }
  const blocks=(W,Rd)=>`${W&&W.items.length?`<div class="card2">⚪ أبيض: <b>${n(W.students)}</b> مخدوم · <b>${n(W.squares)}</b> مربع · <b>${n(W.total)}</b> كوبون · ${n(P.couponsOf(W.items,W.sq).length)} كوبون ورقي</div>`:''}${Rd&&Rd.items.length?`<div class="card2" style="border:1px solid #b0361a">🔴 أحمر: <b>${n(Rd.students)}</b> مخدوم · <b>${n(Rd.total)}</b> كوبون · ${n(Rd.items.length)} كوبون ورقي · <bdi dir="ltr">${esc(P.countsText(P.denomCounts(Rd.items)))}</bdi></div>`:''}`;
  const totalOf=()=>(S.res?S.res.total:0)+(S.resRed?S.resRed.total:0);
  const papersOf=()=>(S.res?P.couponsOf(S.res.items,S.res.sq).length:0)+(S.resRed?P.couponsOf(S.resRed.items,P.RED_SQ).length:0);
  const pagesOf=()=>Math.ceil((S.res?P.couponsOf(S.res.items,S.res.sq).length:0)/P.PER_PAGE)+Math.ceil((S.resRed?P.couponsOf(S.resRed.items,P.RED_SQ).length:0)/P.PER_PAGE);
  function prevView(){
    const W=S.res, Rd=S.resRed, N=unionN(), need=String(N), okc=S.conf.trim()===need;
    return `<div class="card2"><b>👁️ معاينة — لسه ما اتخصمش حاجة</b>
      <div class="hint">الأبيض من السيرفر طازة، والأحمر محسوب على الباقي بعد الأبيض (الأرقام النهائية بتتحدد من السيرفر وقت الإصدار). الإصدار النهائي بيخصم من الأرصدة وبيحجز الأكواد والأرقام التسلسلية.</div>
      <div class="card2"><b>${n(N)}</b> مخدوم · <b>${n(totalOf())}</b> كوبون · ${n(papersOf())} كوبون ورقي (${n(pagesOf())} صفحة)</div>
      ${blocks(W,Rd)}${skippedHtml(W)}${Rd?skippedHtml(Rd):''}${itemsHtml(W)}${Rd&&Rd.items.length?itemsHtml(Rd):''}${S.err?`<div class="err">${esc(S.err)}</div>`:''}
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sec" data-fa="pprint">🖨️ طباعة المعاينة (بعلامة «معاينة»)</button><button class="btn" data-fa="iopen"${S.busy||!N?' disabled':''}>✅ إصدار نهائي</button><button class="btn sec" data-fa="back"${S.busy?' disabled':''}>↩️ رجوع</button></div></div>
      ${S.askIssue?`<div class="card2"><b>تأكيد الإصدار النهائي</b><div class="hint">هيتخصم ${n(totalOf())} كوبون من ${n(N)} مخدوم دلوقتي. اكتب عدد المخدومين (<b>${need}</b>) للتأكيد.</div>
        <div class="fld"><label for="fa-conf">العدد</label><input id="fa-conf" type="text" inputmode="numeric" value="${esc(S.conf)}" autocomplete="off"></div>
        <button class="btn" id="fa-igo" data-fa="igo"${okc&&!S.busy?'':' disabled'}>✅ تأكيد وإصدار</button></div>`:''}`;
  }
  function doneView(){
    const W=S.res, Rd=S.resRed, N=unionN(), vo=(W&&W.voided)||(Rd&&Rd.voided);
    return `<div class="card2"><b>${S.reprint?'🖨️ إعادة طباعة (من غير خصم)':'✅ تم الإصدار والخصم'}</b>
      ${vo?'<div class="warn">↩️ الدفعة دي ملغية بالكامل: الكوبونات هتتطبع بعلامة «ملغي».</div>':''}
      <div class="card2"><b>${n(N)}</b> مخدوم · <b>${n(totalOf())}</b> كوبون · ${n(papersOf())} كوبون ورقي${(W&&W.date)||(Rd&&Rd.date)?' · '+esc((W&&W.date)||Rd.date):''}</div>
      ${blocks(W,Rd)}
      ${S.redPending?`<div class="warn">🔴 الأحمر ما اتصدرش (الأبيض اتخصم وخلاص ومش هيتخصم تاني).${S.redErr?'<br>'+esc(S.redErr):''}<div style="margin-top:6px"><button class="btn" data-fa="redretry"${S.busy?' disabled':''}>🔴 أعد إصدار الأحمر</button></div></div>`:''}
      ${S.redNote?`<div class="warn">${esc(S.redNote)}</div>`:''}
      ${S.msg?`<div class="hint">${esc(S.msg)}</div>`:''}${skippedHtml(W)}${Rd?skippedHtml(Rd):''}${itemsHtml(W)}${Rd&&Rd.items.length?itemsHtml(Rd):''}
      <label class="row" style="justify-content:flex-start;gap:8px;cursor:pointer"><input type="checkbox" data-fa="emerg"${S.emerg?' checked':''}> ضمّ ${P.EMERGENCY} كوبونات طوارئ فاضية للكوبونات</label>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-fa="dprint" data-m="all">🖨️ الكل (PDF واحد)</button><button class="btn sec" data-fa="dprint" data-m="coupons">🎟️ الكوبونات</button><button class="btn sec" data-fa="dprint" data-m="sheets">📋 الكشوف والجرد</button></div>
      <div class="hint">من نافذة الطباعة اختار «حفظ كـ PDF» أو الطابعة. الصفحات A4 بدون هوامش، وفعّل «الرسومات والخلفيات» لو ظهرت.</div>
      <button class="btn sec" data-fa="back" style="margin-top:8px">↩️ رجوع للقائمة</button></div>`;
  }

  function render(){
    const d=getData();
    if(!d){ el.innerHTML='<div class="ph">جارٍ تحميل الأرصدة…</div>'; return; }
    el.innerHTML=S.step==='prev'&&S.res?prevView():S.step==='done'&&S.res?doneView():selView(d);   // (S.res دايماً موجود في prev/done حتى لو أحمر بس)
    if(S.step==='sel'&&!S.hist.loaded&&!S.hist.busy) loadHist();
  }
  async function loadHist(){
    const H=S.hist; if(H.busy) return; H.busy=true; H.err=''; 
    try{
      const j=await rpc('paper_batches');
      H.rows=(Array.isArray(j)?j:[]).filter(b=>b&&b.batch_id).map(b=>({batch_id:String(b.batch_id),created_at:b.created_at,students:Number(b.students)||0,total:Number(b.total)||0,active_students:Number(b.active_students)||0,active_total:Number(b.active_total)||0,red:/🔴/.test(String(b.reason||''))}));
      H.loaded=true;
    }catch(e){ H.err=errText(e); H.loaded=true; }
    H.busy=false; if(S.step==='sel') render();
  }
  async function run(fn){
    if(S.busy) return; S.busy=true; S.err=''; render();
    try{ await fn(); }catch(e){ S.err=errText(e); }
    S.busy=false; render();
  }
  const docOf=(mode,mark)=>{ const W=S.res, Rd=S.resRed; return P.buildDoc({items:W?W.items:[],redItems:Rd?Rd.items:[],sq:W?W.sq:P.SQ,date:(W&&W.date)||(Rd&&Rd.date)||key(),bg:BG,stamp:STAMP,mode,mark:mark||((W&&W.voided)||(Rd&&Rd.voided)?'ملغي':''),emergency:S.emerg,batchId:(W&&W.batchId)||(Rd&&Rd.batchId)||null,noRest:S.reprint}); };
  // (v9.551.7) إصدار الأحمر: أرصدة طازة من السيرفر الأول، وبيتبعت بس اللي رصيده الفعلي من 10 لـ 99 (p_sq=10 على رصيد ≥ 100 كان هيصدر أحمر كبير غلط).
  // بيتنده مرتين: بعد الأبيض، وزر «أعد إصدار الأحمر». لو فشل بيفضل الأبيض متخصم والأحمر معلّق (redPending) لحد ما يتعاد.
  async function issueRed(){
    const keys=S.redPending||[]; if(!keys.length) return;
    S.redErr=''; S.redNote='';
    try{
      const bal=new Map(parseBalances(await rpc('coupon_balances')).rows.map(r=>[r.key,r.balance]));
      const {ok,held}=P.redSafeKeys(keys,(k)=>bal.has(k)?bal.get(k):null);
      if(!ok.length){ S.redPending=null; S.redNote=held.length?`الأحمر ما اتصدرش لـ${n(held.length)} مخدوم: رصيدهم الفعلي دلوقتي مش بين ${P.RED_MIN} و${P.SQ-1}.`:'مفيش أحمر ينفع يتصدر دلوقتي.'; return; }
      const j=P.parseIssue(await rpc('paper_issue',{p_keys:ok,p_sq:P.RED_SQ,p_label:P.RED_LABEL}));
      S.resRed=j; S.redPending=null;
      if(held.length) S.redNote=`الأحمر ما اتصدرش لـ${n(held.length)} مخدوم: رصيدهم الفعلي دلوقتي مش بين ${P.RED_MIN} و${P.SQ-1}.`;
      S.hist.loaded=false;
      try{ await onChanged(); }catch(e){}
    }catch(e){ S.redErr=errText(e); }
  }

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
    if(a==='test'){ printHtml(P.couponPages(P.testCoupons(),{bg:BG,stamp:STAMP,date:key(),sq:P.SQ,mark:'تجربة'})+P.couponPages(P.testRedCoupons(),{bg:BG,stamp:STAMP,date:key(),sq:P.RED_SQ,mark:'تجربة'})); return; }
    if(a==='preview'){
      const d=getData(); if(!d) return;
      const chosen=chosenOf(ensureSel(d)), wRows=chosen.filter(r=>r.squares>0), rRows=S.red?chosen.filter(r=>r.redValue>0):[];
      if(!wRows.length&&!rRows.length){ S.err='اختار مخدوم واحد على الأقل (عنده أبيض، أو أحمر لو «ضم الأحمر» مفعّلة).'; render(); return; }
      await run(async()=>{
        const W=wRows.length?P.parseIssue(await rpc('paper_preview',{p_keys:wRows.map(r=>r.key),p_sq:P.SQ})):P.parseIssue(null);
        const roKeys=rRows.filter(r=>!(r.squares>0)).map(r=>r.key);   // أحمر بس (رصيده < 100): السيرفر بيحسبه صح وبيدّينا الكود الجاي
        const RO=roKeys.length?P.parseIssue(await rpc('paper_preview',{p_keys:roKeys,p_sq:P.RED_SQ})):null;
        const wantRed=new Set(rRows.map(r=>r.key)), rp=P.redPreview(W.items.filter(x=>wantRed.has(x.key)),RO);
        W.date=key(); S.res=W; S.resRed=P.redResult(rp.items,rp.skipped,{date:key()});
        S.step='prev'; S.askIssue=false; S.conf=''; S.reprint=false; S.msg=''; S.redPending=null; S.redErr=''; S.redNote='';
      });
      return;
    }
    if(a==='back'){ S.step='sel'; S.res=null; S.resRed=null; S.redPending=null; S.redErr=''; S.redNote=''; S.askIssue=false; S.conf=''; S.err=''; S.msg=''; S.hist.loaded=false; render(); return; }
    if(a==='pprint'){ printHtml(docOf('all','معاينة — غير صالح')); return; }
    if(a==='iopen'){ S.askIssue=true; S.conf=''; render(); el.querySelector('#fa-conf')?.focus(); return; }
    if(a==='igo'){
      const W=S.res, Rd=S.resRed; if(!W||S.conf.trim()!==String(unionN())) return;
      await run(async()=>{
        const rKeys=(Rd?Rd.items:[]).map(x=>x.key);
        let wj=P.parseIssue(null);
        if(W.items.length) wj=P.parseIssue(await rpc('paper_issue',{p_keys:W.items.map(x=>x.key),p_sq:P.SQ,p_label:null}));   // لو فشل هنا ما اتخصمش حاجة ونفضل في المعاينة
        // من هنا الأبيض اتخصم فعلاً (لو كان فيه)
        S.res=wj; S.resRed=null; S.step='done'; S.reprint=false; S.askIssue=false; S.conf=''; S.sel=null; S.hist.loaded=false;
        S.redPending=rKeys.length?rKeys:null; S.redErr=''; S.redNote='';
        S.msg='اتخصمت الكوبونات واتحجزت الأرقام. اطبع دلوقتي، ولو قفلت الصفحة ارجع من «سجل الإصدارات» وأعد الطباعة بنفس الأرقام.';
        try{ await onChanged(); }catch(e){}
        if(S.redPending) await issueRed();
      });
      return;
    }
    if(a==='redretry'){ await run(async()=>{ await issueRed(); }); return; }
    if(a==='dprint'){ printHtml(docOf(b.dataset.m||'all')); return; }
    if(a==='reprint'){
      await run(async()=>{ const j=P.parseIssue(await rpc('paper_reprint',{p_batch:b.dataset.id}));
        if(j.red){ S.res=P.parseIssue(null); S.resRed=j; } else { S.res=j; S.resRed=null; }   // (v9.551.7) دفعة حمرا (sq=10) بتتطبع بالتصميم الأحمر
        S.step='done'; S.reprint=true; S.msg=''; S.redPending=null; S.redErr=''; S.redNote=''; });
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
    else if(t.dataset.fa==='red'){ S.red=t.checked; const d=getData(), sm=el.querySelector('#fa-sum'), l=el.querySelector('#fa-list'); if(d){ const e=ensureSel(d); if(sm) sm.innerHTML=sumHtml(e); if(l) l.innerHTML=listHtml(e); } }
  });
  el.addEventListener('input',(ev)=>{
    const t=ev.target; if(!(t instanceof HTMLInputElement)) return;
    if(t.id==='fa-q'){ S.q=t.value; const d=getData(), l=el.querySelector('#fa-list'); if(d&&l) l.innerHTML=listHtml(ensureSel(d)); }
    else if(t.id==='fa-conf'){ S.conf=t.value.replace(/[٠-٩]/g,(c)=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)); const g=el.querySelector('#fa-igo'); if(g) g.disabled=S.busy||!S.res||S.conf.trim()!==String(unionN()); }
    else if(t.id==='fa-vr'&&S.vd) S.vd.reason=t.value;
  });

  return {el,refresh:render};
}
