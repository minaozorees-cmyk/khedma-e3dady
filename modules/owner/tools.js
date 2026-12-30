// أدوات المالك (v9.6): نسخة احتياطية كاملة + ترقية الصفوف آخر السنة + (v9.24) زر تنشيط Supabase يدوياً. للمالك فقط (الحماية الفعلية: RLS + promote_grades).
import {api,all,errMsg,fmt,dayDiff,SB} from '../../js/sapi.js';
import {esc} from '../../js/consts.js';
import {ICON_SET,iconHtml,imgFallback,en as glEn,okImage,photoHtml,shrinkImage,reqRowsHtml,ownerRoundsHtml} from '../me/goals.js';   // (v9.564) «أهدافي»: نفس قائمة الأيقونات المسموحة
import {ownerHtml as msHtml,readOwner as msRead,checkSave as msCheck,awardsHtml as gaHtml,bulkItems as gaBulk,filterPending as gaFilter,tasmeeHtml as gtHtml} from '../me/missions.js';   // (v9.566 + v9.569 تسميع)
const GR=['الأول الإعدادي','الثاني الإعدادي','الثالث الإعدادي'];
const TABLES=[['profiles','id'],['results','id'],['sessions','id'],['book_opens','id'],['books','id'],['messages','id'],['message_targets','message_id,profile_id'],['message_reads','message_id,profile_id'],
  ['meetings','id'],['attendance','meeting_id,profile_id'],['followups','id'],['requests','id'],['audit_log','id'],['app_meta','key']];
const lastKA=()=>{ try{ return localStorage.getItem('lastKeepAlive')||''; }catch(e){ return ''; } };
const lastBk=()=>{ try{ return localStorage.getItem('lastBackup')||''; }catch(e){ return ''; } };
function download(name,text,type){
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([text],{type})); a.download=name; document.body.appendChild(a); a.click();
  setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },1500);
}
const csvCell=(v)=>{ const s=v==null?'':String(v); return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s; };
const toCsv=(cols,rows)=>'\uFEFF'+[cols.map(c=>c[1]).join(','),...rows.map(r=>cols.map(c=>csvCell(r[c[0]])).join(','))].join('\r\n');
const stamp=()=>new Date().toISOString().slice(0,10);

const BANNER_DEFAULT='img/me/scene-header.webp';   // (v9.552) نفس صورة «حسابي» — تناسق الهوية
const GL_ICON_LABEL={gift:'🎁 هدية',star:'⭐ نجمة',trophy:'🏆 كأس',crown:'👑 تاج',chest:'🧰 صندوق',laurel:'🌿 إكليل',target:'🎯 هدف','book-journey':'📘 كتاب'};   // (v9.564)
// (v9.572) 8 صور مصغرة تحت قائمة الأيقونة — الضغط بيغيّر نفس القائمة
function glPick(sel){
  return `<div class="glpick" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">${ICON_SET.map(k=>`<button type="button" data-a="glIcon" data-k="${k}" aria-label="${GL_ICON_LABEL[k]}" aria-pressed="${k===sel}" style="width:44px;height:44px;padding:4px;border-radius:12px;cursor:pointer;background:var(--bg-2);border:2px solid ${k===sel?'var(--gold)':'var(--line)'}">${iconHtml(k,true,30)}</button>`).join('')}</div>`;
}
const glMark=(sel)=>sel.parentNode.querySelectorAll('.glpick button').forEach(b=>{ const on=b.dataset.k===sel.value; b.style.borderColor=on?'var(--gold)':'var(--line)'; b.setAttribute('aria-pressed',on); });
function glListHtml(gifts,images={}){   // (v9.564) صف تعديل لكل هدية: العنوان/الكوبونات/الأيقونة/الكمية/التفعيل + حفظ/حذف
  if(!gifts.length) return '<p class="hint">لسه مفيش هدايا مضافة.</p>';
  return [...gifts].sort((a,b)=>a.coupons-b.coupons).map(g=>`
    <div class="row gl-row" data-gid="${esc(g.id)}" style="display:block;margin-bottom:10px">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
        ${okImage(images[g.id])?`<span style="width:56px;height:56px;display:block">${photoHtml(images[g.id])}</span><button class="btn sec" style="width:auto" data-a="glImgDel">إزالة الصورة</button>`:''}
        <label class="btn sec" style="width:auto;cursor:pointer">🖼️ اختار صورة<input type="file" class="gl-file" accept="image/*" hidden></label>
      </div>
      <div class="fld"><label>اسم الهدية</label><input class="glt" value="${esc(g.title)}" maxlength="80"></div>
      <div class="fld"><label>الكوبونات</label><input class="glc" type="number" min="1" step="1" dir="ltr" value="${g.coupons}"></div>
      <div class="fld"><label>الأيقونة</label><select class="gli">${ICON_SET.map(k=>`<option value="${k}" ${k===g.icon?'selected':''}>${esc(GL_ICON_LABEL[k]||k)}</option>`).join('')}</select>${glPick(ICON_SET.includes(g.icon)?g.icon:'gift')}</div>
      <div class="fld"><label>الكمية (فاضي = غير محدودة)</label><input class="gls" type="number" min="0" step="1" dir="ltr" value="${g.stock==null?'':g.stock}"></div>
      <label style="display:flex;align-items:center;gap:8px;margin:6px 0"><input class="gla" type="checkbox" ${g.active!==false?'checked':''}> ظاهرة للمخدومين</label>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sec" style="${SB}" data-a="glSaveGift">حفظ</button><button class="x" style="${SB}" data-a="glDelGift">🗑️ حذف نهائي</button></div>
    </div>`).join('');
}
// (v9.585) «رحلة الكنوز» — امتحان شامل (تبويب المالك). دوال نقية (بتتختبر في tests/treasure-owner.test.mjs) — السيرفر هو الحكم النهائي.
const trxStr=(v)=>typeof v==='string'?v.trim():'';
export function trxParse(text,books){   // فحص ملف الأسئلة قبل الرفع، برسائل فيها رقم السؤال
  let j; try{ j=JSON.parse(String(text).replace(/^\uFEFF/,'').trim()); }catch(e){ return {errors:['الملف مش JSON صحيح (راجع الفواصل والأقواس).']}; }
  const list=j&&j.questions, errors=[], counts={}, seen=new Map(), questions=[];
  if(!Array.isArray(list)) return {errors:['الملف مفيهوش قائمة "questions".']};
  if(!books||!books.length) errors.push('اختار سفر واحد على الأقل من القائمة.');
  if(list.length<40||list.length>100) errors.push(`عدد الأسئلة ${list.length} — لازم من 40 لـ 100.`);
  list.forEach((x,i)=>{
    const n=i+1, bad=(m)=>errors.push(`السؤال ${n}: ${m}`);
    if(!x||typeof x!=='object') return bad('شكله غلط.');
    const q=trxStr(x.q), book=trxStr(x.book), opts=Array.isArray(x.opts)?x.opts.map(o=>typeof o==='number'?String(o):trxStr(o)):[];
    if(!q) bad('نص السؤال (q) ناقص.');
    else if(seen.has(q)) bad(`مكرر (نفس السؤال ${seen.get(q)}).`); else seen.set(q,n);
    if(opts.length<2||opts.length>6||opts.some(o=>!o)) bad('الاختيارات (opts) لازم تكون من 2 لـ 6 ومفيهاش فاضي.');
    else if(!Number.isInteger(x.ans)||x.ans<0||x.ans>=opts.length) bad('رقم الإجابة (ans) غلط — بيبدأ من 0.');
    if(!book) bad('السفر (book) ناقص.');
    else if(books&&books.length&&!books.includes(book)) bad(`سفر «${book}» مش من المختارين.`);
    else counts[book]=(counts[book]||0)+1;
    questions.push({book,q,opts,ans:x.ans,ref:trxStr(x.ref)});
  });
  if(!errors.length) books.filter(b=>!counts[b]).forEach(b=>errors.push(`سفر «${b}» مختار ومفيش له أسئلة.`));
  const verses=j.verses==null?[]:j.verses;
  if(!Array.isArray(verses)||verses.some(v=>!v||!trxStr(v.text)||!trxStr(v.ref))) errors.push('"verses" لازم تكون قائمة، وكل آية فيها text و ref.');
  return errors.length?{errors}:{errors,counts,questions,verses};
}
export function trxStatus(i){   // التاريخ «النهارده» من السيرفر (القاهرة)
  if(!i.visible) return 'مخفي — الكارت «قريباً»';
  const total=Object.values(i.counts||{}).reduce((s,n)=>s+Number(n),0);
  if(i.end&&i.today>i.end) return `انتهى (${i.end})`;
  if(total<40) return `ناقص أسئلة (${total} من 40) — الكارت «قريباً»`;
  if(!i.date) return 'من غير تاريخ بداية — الكارت «قريباً»';
  if(i.today<i.date) return `قريباً (${i.date})`;
  return `مفتوح (${i.date} ← ${i.end||'من غير نهاية'})`;
}
export function trxFormError(f){
  if(f.start&&f.end&&f.end<f.start) return 'تاريخ النهاية قبل تاريخ البداية.';
  if(f.visible&&!f.start) return 'لازم تحدد تاريخ البداية قبل الإظهار.';
  return '';
}
export const trxWillClose=(f,today)=>!f.visible||f.start>today||!!(f.end&&f.end<today);   // الحفظ ده هيقفل على اللي في النص؟
export const trxEligible=(rows)=>(rows||[]).filter(r=>r.closed&&!r.approved&&r.tier>0);
export function trxRowsHtml(rows){
  if(!rows) return '<p class="hint">النتائج ما اتحملتش.</p>';
  if(!rows.length) return '<p class="hint">لسه محدش بدأ.</p>';
  return rows.map(r=>{
    const state=r.approved?'معتمد ✅':!r.closed?`لسه بيمتحن (${glEn(r.answered)}/40)`:
      (r.finished?'خلص':'لم يكمل')+(r.tier>0?' · بانتظار الاعتماد':' · أقل من 10');
    return `<div class="row" style="display:block;border-top:1px solid var(--bg-3);padding:8px 0">
      <b>${esc(r.name||'')}</b> <small>${esc(r.grade||'')}${r.is_current===false?' · امتحان سابق':''}</small>
      <p class="hint">صح ${glEn(r.correct)}/40 · المجموع ${glEn(r.score)}/100 · الشريحة 🪙 ${glEn(r.tier)}<br>${state}</p>
      ${r.closed&&!r.approved&&r.tier>0?`<button class="btn sec" style="${SB}" data-a="trxOk" data-id="${esc(r.id)}">اعتماد</button>`:''}</div>`;
  }).join('');
}
const TRX_ERR={bad_count:'عدد الأسئلة لازم من 40 لـ 100.',no_books:'اختار سفر واحد على الأقل.',bad_question:'فيه سؤال ناقص أو غلط.',duplicate_question:'فيه سؤال مكرر.',
  book_without_questions:'فيه سفر مختار من غير أسئلة.',exam_locked:'فيه مخدوم بدأ خلاص — لتغيير الأسئلة اعمل «امتحان جديد».',bad_range:'تاريخ النهاية قبل تاريخ البداية.',
  open_date_required:'لازم تحدد تاريخ البداية قبل الإظهار.',not_eligible:'المحاولة دي لسه مفتوحة أو مجموعها أقل من 10.',already_approved:'اتعتمدت قبل كده.',
  start_required:'حدد تاريخ بداية الكوبونات من المحفظة الأول.',unknown_student:'المخدوم ده مش موجود (ممكن اتمسح).'};
export const trxErr=(x)=>TRX_ERR[x&&x.body&&x.body.message]||errMsg(x);
// (v9.588) «تحديد الأسفار» — كارت قابل للطي. عرض بس: نفس .trx-book ونفس S.trx.sel.
let trxBooksOpen=false;   // مقفول افتراضياً؛ على مستوى الملف عشان يفضل بعد إعادة الرسم وإعادة فتح القسم
const TRX_BOOKS_CSS=`<style>
.trxb{border:1px solid var(--line-2);border-radius:14px;background:var(--bg-2);overflow:hidden;margin:8px 0}
.trxb-head{display:flex;align-items:center;gap:10px;width:100%;min-height:52px;padding:10px 12px;background:none;border:0;color:var(--ink);font-family:'Cairo',sans-serif;font-weight:700;font-size:.95rem;cursor:pointer;text-align:start}
.trxb-head:focus-visible{outline-offset:-3px}
.trxb-head svg{flex:none;fill:none;stroke:var(--gold);stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.trxb-title{flex:1;min-width:0;color:var(--gold)}
.trxb-count{flex:none;font-size:.75rem;padding:2px 10px;border-radius:99px;border:1px solid var(--line-2);background:var(--bg-3)}
.trxb-arrow{transition:transform .25s ease}
.trxb.open .trxb-arrow{transform:rotate(180deg)}
.trxb-wrap{display:grid;grid-template-rows:0fr;visibility:hidden;transition:grid-template-rows .25s ease,visibility 0s .25s}
.trxb.open .trxb-wrap{grid-template-rows:1fr;visibility:visible;transition:grid-template-rows .25s ease}
.trxb-clip{min-height:0;overflow:hidden}
.trxb-body{padding:10px;border-top:1px solid var(--line)}
.trxb-tools{display:flex;gap:8px;margin-bottom:8px}
.trxb-tools .btn{flex:1;margin:0;min-height:40px;padding:6px 10px;font-size:.85rem}
.trxb .trxb-row{display:flex;align-items:center;gap:10px;min-height:38px;margin:4px 0 0;padding:5px 12px;border:1px solid var(--line);border-radius:10px;cursor:pointer;font-size:.9rem}
.trxb .trxb-row.on{background:color-mix(in srgb,var(--blue) 14%,transparent);box-shadow:inset -4px 0 0 var(--gold)}
.trxb .trxb-row input[type=checkbox]{flex:none;width:18px;height:18px;margin:0;padding:0;accent-color:var(--blue)}
.trxb-row span{min-width:0}
@media (prefers-reduced-motion:reduce){.trxb-wrap,.trxb.open .trxb-wrap,.trxb-arrow{transition:none}}
</style>`;
export function trxBooksHtml(books,sel,open){
  const n=books.filter(b=>sel.includes(b.id)).length;
  return TRX_BOOKS_CSS+`<div class="trxb${open?' open':''}">
    <button type="button" class="trxb-head" data-a="trxBooks" aria-expanded="${!!open}" aria-controls="trxbBody">
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6.5C10 4.8 6.5 4.5 3 5v14c3.5-.5 7-.2 9 1.5 2-1.7 5.5-2 9-1.5V5c-3.5-.5-7-.2-9 1.5zM12 6.5v14"/></svg>
      <span class="trxb-title">تحديد الأسفار</span>
      <span class="trxb-count">المختار: ${glEn(n)} من ${glEn(books.length)}</span>
      <svg class="trxb-arrow" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
    </button>
    <div class="trxb-wrap" id="trxbBody"><div class="trxb-clip"><div class="trxb-body">
      <div class="trxb-tools"><button type="button" class="btn sec" data-a="trxBooksAll"${n===books.length?' disabled':''}>تحديد الكل</button><button type="button" class="btn sec" data-a="trxBooksNone"${sel.length?'':' disabled'}>إلغاء التحديد</button></div>
      ${books.length?books.map(b=>{ const on=sel.includes(b.id); return `<label class="trxb-row${on?' on':''}"><input type="checkbox" class="trx-book" value="${esc(b.id)}" ${on?'checked':''}> <span>${esc(b.title)} <small dir="ltr">(${esc(b.id)})</small></span></label>`; }).join(''):'<p class="hint">مفيش أسفار اتحملت.</p>'}
    </div></div></div></div>`;
}
export async function mount(el,{role}={}){
  if(role!=='owner'){ el.innerHTML='<div class="ph">هذه الصفحة للمالك فقط.</div>'; return; }
  const S={profiles:[],last:'',busy:false,banner:{url:'',enabled:false},goals:{active:false,whatsapp:'',gifts:[]},missions:null,pending:null,history:[],tasmeeProfiles:[],trx:{info:null,rows:null,books:[],sel:[],form:{visible:false,start:'',end:''},raw:'',draft:null,msg:null}};
  const root=document.createElement('div'); root.className='gate'; root.style.maxWidth='720px'; el.innerHTML=''; el.appendChild(root);
  const only=((arguments[1]||{}).only)||''; let glTab='gifts', gaTab='all'; if(only) root.className='';   // (v9.568) قسم «أهدافي» في لوحة المالك
  const $=(s)=>root.querySelector(s), say=(t,bad)=>{ const m=$('#msg'); if(m) m.innerHTML=t?`<div class="${bad?'err':'hint'}">${esc(t)}</div>`:''; };
  const lbl=()=>{ const d=new Date(), y=d.getFullYear(); return d.getMonth()>=5?`${y}-${y+1}`:`${y-1}-${y}`; };   // السنة الدراسية المنتهية (تُعدَّل يدوياً)
  function paint(){
    const cnt=(g)=>S.profiles.filter(p=>!p.deleted_at&&!p.archived_at&&p.grade===g).length, bk=lastBk(), old=!bk||dayDiff(bk)>30;
    root.innerHTML=`<div id="msg"></div>
      <div class="card2"><b>💾 نسخة احتياطية كاملة</b>
        <p class="hint">${bk?'آخر نسخة: '+fmt(bk):'لم تُؤخذ نسخة بعد.'}</p>${old?'<div class="warn">خد نسخة احتياطية (مرة كل شهر على الأقل). الخطة المجانية في Supabase مفيهاش نسخ تلقائية.</div>':''}
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn" style="${SB}" data-a="json">تنزيل كل البيانات (JSON)</button><button class="btn sec" style="${SB}" data-a="csvp">CSV المخدومين</button><button class="btn sec" style="${SB}" data-a="csvr">CSV النتائج</button></div>
        <p class="warn" style="margin-top:8px">الملفات فيها بيانات شخصية وأكواد استرجاع، احفظها في مكان آمن ولا تشاركها. النسخة لا تشمل كلمات سر الحسابات.</p></div>
      <div class="card2"><b>🖼️ بانر الهيدر (حسب المناسبة)</b>
        <p class="hint">صورة عريضة خلف عنوان «خدمة إعدادي» في كل الصفحات (ما عدا «حسابي» — تفضل بتصميمها الخاص). رابط خارجي أو مسار داخل الريبو زي <span dir="ltr">img/banners/christmas.webp</span>.</p>
        <div class="fld"><label for="bnrUrl">رابط الصورة</label><input id="bnrUrl" value="${esc(S.banner.url||'')}" maxlength="500" dir="ltr" placeholder="${esc(BANNER_DEFAULT)}"></div>
        <label style="display:flex;align-items:center;gap:8px;margin:8px 0"><input id="bnrOn" type="checkbox" ${S.banner.enabled?'checked':''}> تفعيل البانر</label>
        <div class="hdr-banner-preview" style="position:relative;height:90px;border-radius:12px;overflow:hidden;background:var(--bg-3);margin:8px 0">
          <img id="bnrPrev" src="${esc(S.banner.url||BANNER_DEFAULT)}" alt="" style="width:100%;height:100%;object-fit:cover;display:${S.banner.enabled?'block':'none'}">
          <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(10,27,61,.65),rgba(10,27,61,.9));display:${S.banner.enabled?'block':'none'}" id="bnrShade"></div>
          <div style="position:absolute;inset:0;display:flex;align-items:center;padding:0 14px;color:#fff;font-weight:700">📖 خدمة إعدادي</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" style="${SB}" data-a="bnrSave">حفظ</button><button class="btn sec" style="${SB}" data-a="bnrReset">رجوع للافتراضي</button></div></div>
      <div class="card2" data-gl="gifts"><b>🎯 أهدافي — خط الهدايا</b>
        <p class="hint">كارت «أهدافي» في «حسابي» يفضل «قريباً» لحد ما تفعّله هنا. </p>
        <label style="display:flex;align-items:center;gap:8px;margin:8px 0"><input id="glOn" type="checkbox" ${S.goals.active?'checked':''}> «أهدافي» شغّالة أمام المخدومين</label>
        <div class="fld"><label for="glWa">رقم واتساب المالك (لاستلام طلبات الهدايا)</label><input id="glWa" value="${esc(S.goals.whatsapp||'')}" maxlength="20" dir="ltr" placeholder="01xxxxxxxxx"></div>
        <button class="btn" style="${SB}" data-a="glSaveSettings">حفظ</button>
        <h4 style="margin:16px 0 6px">الهدايا على الخط (${glEn(S.goals.gifts.length)})</h4>
        <div id="glList">${glListHtml(S.goals.gifts,S.goals.images)}</div>
        <h4 style="margin:16px 0 6px">إضافة هدية جديدة</h4>
        <div class="fld"><label for="glNTitle">اسم الهدية</label><input id="glNTitle" maxlength="80"></div>
        <div class="fld"><label for="glNCoupons">عدد الكوبونات المطلوب</label><input id="glNCoupons" type="number" min="1" step="1" dir="ltr"></div>
        <div class="fld"><label for="glNIcon">الأيقونة</label><select id="glNIcon">${ICON_SET.map(k=>`<option value="${k}">${esc(GL_ICON_LABEL[k]||k)}</option>`).join('')}</select>${glPick(ICON_SET[0])}</div>
        <div class="fld"><label for="glNStock">الكمية المتاحة (سيبها فاضية = غير محدودة)</label><input id="glNStock" type="number" min="0" step="1" dir="ltr"></div>
        <div id="glErr" class="err"></div>
        <button class="btn" style="${SB}" data-a="glAdd">إضافة الهدية</button></div>
      <div data-gl="ms">${msHtml(S.missions,SB)}</div>
      <div class="card2" data-gl="ms">${ownerRoundsHtml(S.rounds)}</div>
      <div data-gl="req">${reqRowsHtml(S.requests)}</div>
      <div data-gl="ga">${gaBlock()}</div>
      <div data-gl="treasures">${trBlock()}</div>
      <div class="card2"><b>🟢 تنشيط Supabase (Keep-Alive)</b>
        <p class="hint">${lastKA()?'آخر طلب يدوي من الجهاز ده: '+fmt(lastKA()):'لم يُرسل طلب يدوي من الجهاز ده.'}</p>
        <p class="hint">بيبعت طلب قراءة خفيف عشان المشروع المجاني ما يتوقفش لو فضل ٧ أيام من غير نشاط. الـGitHub Action بيعمله تلقائياً كل ٣ أيام، والزر ده للتأكد أو للطوارئ.</p>
        <button class="btn sec" style="${SB}" data-a="ping">إرسال الآن</button></div>
      <div class="card2"><b>🎓 ترقية الصفوف (آخر السنة)</b>
        <p class="hint">الأول ← الثاني · الثاني ← الثالث · الثالث ← <b>يتأرشفوا</b> (مش بيتمسحوا؛ بيختفوا من الطاقم والمراسلات ويفضلوا عندك في «مؤرشف»).</p>
        <div class="stats">${GR.map(g=>`<div class="st"><b>${cnt(g)}</b><small>${g.replace(' الإعدادي','')}</small></div>`).join('')}</div>
        <p class="hint">${S.last?'آخر ترقية اتنفذت لسنة: '+esc(S.last):'لم تُنفَّذ ترقية بعد.'}</p>
        <div class="fld"><label for="yl">السنة الدراسية المنتهية</label><input id="yl" value="${esc(lbl())}" maxlength="20" dir="ltr"></div>
        <div class="fld"><label for="yc">اكتب كلمة «ترقية» للتأكيد</label><input id="yc" autocomplete="off"></div>
        <div class="err" id="yerr"></div><button class="x" data-a="promote">تنفيذ الترقية</button></div>`;
    splitGoals();   // (v9.568)
  }
  // (v9.568) أدوات المالك من غير «أهدافي»؛ ولوحة المالك ← أهدافي: التلات أقسام بس ببار
  function splitGoals(){
    if(!only){ root.querySelectorAll('[data-gl]').forEach(n=>n.remove()); return; }
    [...root.children].forEach(n=>{ if(n.id!=='msg'&&!n.dataset.gl) n.remove(); });
    const n=S.pending?S.pending.length:0, bar=document.createElement('div'); bar.className='tabs2';
    bar.innerHTML=[['gifts','خط الهدايا'],['req','📨 طلبات'+((S.requests||[]).filter(x=>x.status==='pending').length?` (${S.requests.filter(x=>x.status==='pending').length})`:'')],['ms','المهمات'],['ga','اعتماد المهمات'+(n?` (${n})`:'')],['treasures','🏆 رحلة الكنوز']].map(([k,l])=>`<button data-a="glTab" data-g="${k}" style="font-size:.8rem;padding:9px 4px">${l}</button>`).join('');
    root.prepend(bar); showGl();
  }
  function showGl(){   // إخفاء/إظهار بس، عشان اللي اتكتب ومتحفظش ما يضيعش
    root.querySelectorAll('[data-gl]').forEach(n=>{ n.style.display=n.dataset.gl===glTab?'':'none'; });
    root.querySelectorAll('[data-a="glTab"]').forEach(b=>b.classList.toggle('on',b.dataset.g===glTab));
  }
  const gaBlock=()=>gaHtml(S.pending,S.history,SB,gaTab,gtHtml(S.missions,S.tasmeeProfiles,SB));   // (v9.572)
  // (v9.585) «رحلة الكنوز» — امتحان شامل: الظهور والتواريخ · الأسفار · الأسئلة · النتائج
  const trBlock=()=>{
    const T=S.trx, i=T.info, head='<div class="card2"><div class="trx-hero" style="display:flex;align-items:center;gap:10px;margin-bottom:10px"><img src="img/me/trophy.png" alt="" width="44" height="44" style="object-fit:contain"><b style="flex:1;font-size:1.2rem">رحلة الكنوز</b><img src="img/me/chest.png" alt="" width="84" height="84" style="object-fit:contain"></div>';   // (v9.588)
    if(!i||!i.today) return head+'<p class="warn">لازم تشغّل supabase/treasure_exam_dates.sql في Supabase (أو مفيش نت)، وبعدها افتح الصفحة تاني.</p></div>';
    const total=Object.values(i.counts||{}).reduce((s,n)=>s+Number(n),0), locked=i.started>0, d=T.draft;
    const known=T.books.map(b=>b.id), books=[...T.books,...(i.books||[]).filter(id=>!known.includes(id)).map(id=>({id,title:id}))];
    const title=(id)=>(books.find(b=>b.id===id)||{title:id}).title;
    const per=(c)=>Object.keys(c||{}).map(id=>`${esc(title(id))}: ${glEn(c[id])}`).join(' · ');
    return head+`
      <a class="btn sec" style="${SB}" href="${new URL('../../pages/treasure-island.html?preview=1',import.meta.url).href}">🎮 تجربة اللعبة</a>
      ${T.msg?`<div class="${T.msg.bad?'err':'hint'}" role="status">${esc(T.msg.t)}</div>`:''}
      <p class="hint">الحالة: <b>${esc(trxStatus(i)).replace(/\d{4}-\d{2}-\d{2}/g,'<bdi dir="ltr">$&</bdi>')}</b><br>الأسئلة: ${glEn(total)}${total?' ('+per(i.counts)+')':''} · بدأوا: ${glEn(i.started)}</p>
      <label style="display:flex;align-items:center;gap:8px;margin:8px 0"><input id="trxOn" type="checkbox" ${T.form.visible?'checked':''}> إظهار الامتحان للمخدومين</label>
      <div class="fld"><label for="trxStart">تاريخ البداية</label><input id="trxStart" type="date" dir="ltr" value="${esc(T.form.start)}"></div>
      <div class="fld"><label for="trxEnd">تاريخ النهاية (فاضي = من غير نهاية)</label><input id="trxEnd" type="date" dir="ltr" value="${esc(T.form.end)}"></div>
      <p class="hint">يوم النهاية مفتوح كله، وبعده يتقفل على الكل.</p>
      <button class="btn" style="${SB}" data-a="trxSave">حفظ</button>
      <h4 style="margin:16px 0 6px">الأسفار والأسئلة</h4>
      ${locked?'<p class="warn">الأسئلة مقفولة لأن فيه مخدوم بدأ. للتغيير اعمل «امتحان جديد».</p>':`
      ${trxBooksHtml(books,T.sel,trxBooksOpen)}
      <p class="hint">في الملف، قيمة book لازم تكون المعرّف اللي بين القوسين. الأسفار بتتحفظ مع رفع الأسئلة.</p>
      <label class="btn sec" style="width:auto;cursor:pointer">📄 اختار ملف JSON<input type="file" id="trxFile" accept=".json,application/json,text/plain" hidden></label>
      <details style="margin:8px 0" ${T.pasteOpen?'open':''}><summary>أو الصق JSON</summary><textarea id="trxPaste" rows="6" dir="ltr" style="width:100%">${esc(T.raw)}</textarea><button class="btn sec" style="${SB}" data-a="trxPasted">افحص النص</button></details>
      ${!d?'':d.errors.length?`<div class="err">${d.errors.slice(0,8).map(esc).join('<br>')}${d.errors.length>8?`<br>و ${glEn(d.errors.length-8)} خطأ تاني.`:''}</div>`
        :`<p class="hint">الملف سليم ✅ ${glEn(d.questions.length)} سؤال (${per(d.counts)}) · آيات: ${glEn(d.verses.length)}</p><button class="btn" style="${SB}" data-a="trxUpload">ارفع الأسئلة</button>`}`}
      <h4 style="margin:16px 0 6px">النتائج</h4>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sec" style="${SB}" data-a="trxReload">🔄 تحديث</button>${trxEligible(T.rows).length?`<button class="btn" style="${SB}" data-a="trxAll">اعتماد الكل (${glEn(trxEligible(T.rows).length)})</button>`:''}</div>
      ${trxRowsHtml(T.rows)}
      <h4 style="margin:16px 0 6px">امتحان جديد</h4>
      <p class="hint">النتائج القديمة ما بتتمسحش، والمخدومين يقدروا يمتحنوا تاني.</p>
      <button class="x" style="${SB}" data-a="trxNew">امتحان جديد</button></div>`;
  };
  root.addEventListener('change',(e)=>{   // (v9.585)
    const el=e.target;
    if(el.id==='trxFile'){ const f=el.files[0]; if(!f) return;
      if(f.size>1024*1024){ trxSay('الملف أكبر من اللازم.',true); return; }
      f.text().then(trxCheck,()=>trxSay('ما قدرتش أقرا الملف.',true)); }
    else if(el.classList.contains('trx-book')){ S.trx.sel=[...root.querySelectorAll('.trx-book:checked')].map(x=>x.value); trxCheck(S.trx.raw); }
  });
  root.addEventListener('input',(e)=>{   // (v9.585) نحتفظ بالمكتوب لحد الحفظ
    const k={trxOn:'visible',trxStart:'start',trxEnd:'end'}[e.target.id];
    if(k) S.trx.form[k]=k==='visible'?e.target.checked:e.target.value;
  });
  imgFallback(root);
  const glSetImage=async(gid,img)=>{   // (v9.579)
    try{ await api('/rest/v1/rpc/owner_set_goal_image',{method:'POST',body:{p_id:gid,p_image:img}}); }
    catch(x){ say('الصورة ما اتحفظتش. اتأكد إنك شغّلت goal_images.sql وإن فيه نت.'); return; }
    const m={...(S.goals.images||{})}; if(img) m[gid]=img; else delete m[gid]; S.goals.images=m;
    say(img?'تم حفظ الصورة ✅':'اتشالت الصورة ✅'); paint();
  };
  root.addEventListener('change',async(e)=>{
    if(e.target.matches('.gl-file')){ const file=e.target.files[0], gid=e.target.closest('.gl-row').dataset.gid; if(!file) return;
      let img; try{ img=await shrinkImage(file); }catch(x){ say('الملف ده مش صورة مناسبة.'); return; }
      return glSetImage(gid,img); } if(e.target.matches('.gli,#glNIcon')) glMark(e.target); });
  async function load(){
    try{
      S.profiles=await all('/rest/v1/profiles?select=id,grade,deleted_at,archived_at&order=id.asc');
      const m=await api('/rest/v1/app_meta?select=value&key=eq.last_promotion'); S.last=(m&&m[0]&&m[0].value)||'';
      try{ const b=await api('/rest/v1/rpc/get_header_banner',{method:'POST',body:{}}); if(b) S.banner={url:b.url||'',enabled:!!b.enabled}; }catch(x){}   // (v9.552) فشل جلب البانر لا يوقف باقي الصفحة
      try{ const g=await api('/rest/v1/rpc/owner_get_goals',{method:'POST',body:{}}); if(g) S.goals={active:!!g.active,whatsapp:g.whatsapp||'',gifts:Array.isArray(g.gifts)?g.gifts:[]}; }catch(x){}   // (v9.564) فشل جلب أهدافي لا يوقف باقي الصفحة
      try{ S.goals.images=await api('/rest/v1/rpc/get_goal_images',{method:'POST',body:{}})||{}; }catch(x){}   // (v9.579)
      try{ S.requests=await api('/rest/v1/rpc/owner_get_gift_requests',{method:'POST',body:{}}); }catch(x){ S.requests=null; }   // (v9.581)
      try{ S.rounds=await api('/rest/v1/rpc/owner_get_mission_rounds',{method:'POST',body:{}}); }catch(x){ S.rounds=null; }   // (v9.583)
      try{ S.missions=await api('/rest/v1/rpc/owner_get_goal_missions',{method:'POST',body:{}}); }catch(x){}   // (v9.566)
      try{ trxSetInfo(await rpc('owner_treasure_get',{})); S.trx.rows=await rpc('owner_treasure_results',{}); }catch(x){}   // (v9.585) فشل جلب الكنوز لا يوقف باقي الصفحة
      try{ S.trx.books=await all('/rest/v1/books?select=id,title&order=id.asc'); }catch(x){}
      try{ S.tasmeeProfiles=(await all('/rest/v1/profiles?select=id,name,grade&deleted_at=is.null&archived_at=is.null&order=name.asc'))||[]; }catch(x){}   // (v9.569) تسميع
      await loadAwards();   // (v9.567)
    }catch(e){ say(errMsg(e),true); }
    paint();
  }
  async function dump(){
    const out={app:'خدمة إعدادي',exported_at:new Date().toISOString(),version:'v9.6',tables:{}};
    for(const [t,o] of TABLES){ say(`جارٍ تحميل ${t}…`); out.tables[t]=await all(`/rest/v1/${t}?select=*&order=${o}`); }
    return out;
  }
  async function loadAwards(){   // (v9.567)
    try{
      S.pending=await api('/rest/v1/rpc/owner_goal_pending',{method:'POST',body:{}});
      S.history=await api('/rest/v1/rpc/owner_goal_history',{method:'POST',body:{}});
    }catch(x){ S.pending=null; }
  }
  // (v9.585) «رحلة الكنوز»
  const rpc=(fn,body)=>api('/rest/v1/rpc/'+fn,{method:'POST',body});
  const trxPaint=()=>{ const box=root.querySelector('[data-gl="treasures"]'); if(box) box.innerHTML=trBlock(); };
  const trxSay=(t,bad)=>{ S.trx.msg=t?{t,bad}:null; trxPaint(); root.querySelector('[data-gl="treasures"] [role="status"]')?.scrollIntoView({block:'nearest'}); };
  function trxSetInfo(i){ S.trx.info=i; S.trx.form={visible:!!i.visible,start:i.date||'',end:i.end||''}; if(!S.trx.draft) S.trx.sel=[...(i.books||[])]; }   // الملف المفحوص يفضل على الأسفار اللي اتفحص عليها
  async function trxReload(){
    trxSetInfo(await rpc('owner_treasure_get',{})); S.trx.rows=await rpc('owner_treasure_results',{});
    S.trx.msg=null; trxPaint();
  }
  function trxCheck(raw){
    S.trx.raw=raw; S.trx.draft=raw.trim()?trxParse(raw,S.trx.sel):null; S.trx.msg=null; trxPaint();
  }
  const gaRun=(fn,args,msg)=>async()=>{
    try{ const r=await api('/rest/v1/rpc/'+fn,{method:'POST',body:args}); await loadAwards(); paint(); say(msg(r)); }
    catch(x){ const m=(x.body&&x.body.message)||''; say(m==='would_go_negative'?'الكوبونات دي اتصرفت؛ الإلغاء هيخلي الرصيد بالسالب فمرفوض.':m==='already_handled'?'اتعمل عليها إجراء قبل كده.':errMsg(x),true); }
  };
  async function run(fn,btn){
    if(S.busy) return; S.busy=true; btn.disabled=true;
    try{ await fn(); }catch(e){ say(errMsg(e),true); }
    S.busy=false; btn.disabled=false;
  }
  root.addEventListener('input',(e)=>{   // (v9.569) فلتر اسم التسميع (عرض/إخفاء بس)
    if(e.target.id!=='gtFilter') return;
    const q=e.target.value.trim();
    root.querySelectorAll('#gtList .row').forEach(r=>{ r.style.display=!q||r.dataset.name.includes(q)?'':'none'; });
  });
  root.addEventListener('click',(e)=>{
    const t=e.target.closest('[data-a]'); if(!t||t.disabled) return; const a=t.dataset.a;
    if(a==='json') run(async()=>{ const d=await dump(); download(`نسخة_خدمة_إعدادي_${stamp()}.json`,JSON.stringify(d),'application/json'); try{ localStorage.setItem('lastBackup',new Date().toISOString()); }catch(x){} say('تم تنزيل النسخة ✅'); paint(); },t);
    else if(a==='ping') run(async()=>{
      say('جارٍ إرسال الطلب…'); const t0=Date.now();
      try{ await api('/rest/v1/books?select=id&limit=1'); }
      catch(x){ say(errMsg(x)+' — لو المشروع متوقف اعمل Resume من لوحة Supabase.',true); return; }
      try{ localStorage.setItem('lastKeepAlive',new Date().toISOString()); }catch(x){}
      paint(); say(`تمام ✅ Supabase رد في ${Date.now()-t0} م.ث. المشروع نشط.`);
    },t);
    else if(a==='csvp') run(async()=>{
      const r=await all('/rest/v1/profiles?select=*&order=name.asc');
      download(`المخدومين_${stamp()}.csv`,toCsv([['name','الاسم'],['grade','الصف'],['gender','الجنس'],['phone','التليفون'],['guardian_name','ولي الأمر'],['guardian_phone','تليفون ولي الأمر'],['email','الإيميل'],['created_at','تاريخ التسجيل'],['deleted_at','تاريخ الحذف'],['archived_at','تاريخ الأرشفة']],r),'text/csv;charset=utf-8'); say('تم تنزيل الملف ✅');
    },t);
    else if(a==='csvr') run(async()=>{
      const [p,r]=await Promise.all([all('/rest/v1/profiles?select=id,name,grade&order=id.asc'),all('/rest/v1/results?select=*&order=id.asc')]);
      const nm=Object.fromEntries(p.map(x=>[x.id,x]));
      download(`النتائج_${stamp()}.csv`,toCsv([['name','الاسم'],['grade','الصف'],['book_id','السفر'],['chapter_num','الإصحاح'],['attempt_no','المحاولة'],['score','الدرجة'],['total','من'],['attempted_at','الوقت']],
        r.map(x=>({...x,name:(nm[x.profile_id]||{}).name,grade:(nm[x.profile_id]||{}).grade}))),'text/csv;charset=utf-8'); say('تم تنزيل الملف ✅');
    },t);
    else if(a==='promote') run(async()=>{
      const err=$('#yerr'); err.textContent='';
      const label=$('#yl').value.trim();
      if(!label){ err.textContent='اكتب السنة الدراسية.'; return; }
      if($('#yc').value.trim()!=='ترقية'){ err.textContent='اكتب كلمة «ترقية» للتأكيد.'; return; }
      const bk=lastBk(), warnBk=!bk||dayDiff(bk)>7?'\n⚠️ مفيش نسخة احتياطية في آخر ٧ أيام. الأفضل تاخد نسخة الأول.':'';
      if(!confirm(`تنفيذ الترقية لسنة ${label}؟ الثالث هيتأرشف.${warnBk}\nمتأكد؟`)) return;
      let force=false;
      try{ await api('/rest/v1/rpc/promote_grades',{method:'POST',body:{p_label:label,p_force:false}}); }
      catch(x){
        if(x.body&&x.body.message==='already'){ if(!confirm('الترقية دي اتنفذت قبل كده لنفس السنة. تنفيذها تاني هيرقّي الكل مرة كمان! تكمّل فعلاً؟')) return; force=true; await api('/rest/v1/rpc/promote_grades',{method:'POST',body:{p_label:label,p_force:true}}); }
        else throw x;
      }
      say(force?'اتنفذت الترقية (إجبارياً) ✅':'اتنفذت الترقية ✅'); await load();
    },t);
    else if(a==='bnrSave') run(async()=>{
      const url=$('#bnrUrl').value.trim(), on=$('#bnrOn').checked;
      await api('/rest/v1/rpc/set_header_banner',{method:'POST',body:{p_url:url,p_enabled:on}});
      S.banner={url,enabled:on}; say('تم حفظ البانر ✅'); paint();
    },t);
    else if(a==='bnrReset') run(async()=>{
      if(!confirm('رجوع لصورة الهيدر الافتراضية؟')) return;
      await api('/rest/v1/rpc/set_header_banner',{method:'POST',body:{p_url:BANNER_DEFAULT,p_enabled:true}});
      S.banner={url:BANNER_DEFAULT,enabled:true}; say('تم الرجوع للافتراضي ✅'); paint();
    },t);
    // (v9.566) المهمات
    else if(a==='msSave') run(async()=>{
      const cfg=msRead(root), c=msCheck(S.missions,cfg);
      if(c.error){ say(c.error,true); return; }
      if(c.warn&&!confirm(c.warn)) return;
      try{ S.missions=await api('/rest/v1/rpc/owner_save_goal_missions',{method:'POST',body:{p_config:{...cfg,rev:S.missions&&S.missions.rev}}}); }
      catch(x){   // (v9.570) فورم قديم
        if(!x.body||x.body.message!=='stale_config') throw x;
        S.missions=await api('/rest/v1/rpc/owner_get_goal_missions',{method:'POST',body:{}}); paint(); say('الإعدادات اتغيرت من صفحة أو جهاز تاني. حدّثتها لك — راجع وعدّل تاني.',true); return;
      }
      say('تم حفظ المهمات ✅'); paint();
    },t);
    // (v9.568) بار «أهدافي»
    else if(a==='glTab'){ glTab=t.dataset.g; say(''); showGl(); }
    else if(a==='gaTab'){   // إعادة رسم قسم الاعتماد بس، عشان اللي اتكتب في الأقسام التانية ما يضيعش
      gaTab=t.dataset.g; say(''); const box=root.querySelector('[data-gl="ga"]'); box.innerHTML=gaBlock();
      box.querySelector('.tabs2 .on')?.scrollIntoView({block:'nearest',inline:'nearest'}); }
    else if(a==='glIcon'){ const sel=t.closest('.fld').querySelector('select'); sel.value=t.dataset.k; glMark(sel); }
    // (v9.567 + v9.569 mission-aware) الاعتماد
    else if(a==='gaOne') run(gaRun('owner_goal_approve',{p_items:[{key:t.dataset.k,mission:t.dataset.mission,period:t.dataset.period}],p_bulk:false},(r)=>r.count?`تم الاعتماد ✅ (${r.coupons} كوبون)`:'ماتصرفش: معتمد قبل كده أو الشرط مش متحقق دلوقتي.'),t);
    else if(a==='gaAll'){
      const l=gaBulk(gaFilter(S.pending,gaTab));
      if(confirm(`اعتماد ${l.length} بإجمالي ${l.reduce((s,x)=>s+x.coupons,0)} كوبون؟`)) run(gaRun('owner_goal_approve',{p_items:l.map(x=>({key:x.student_key,mission:x.mission,period:x.period})),p_bulk:true},(r)=>`تم اعتماد ${r.count} (${r.coupons} كوبون) ✅`),t);
    }
    else if(a==='gaNo'){ if(confirm('رفض المهمة دي؟')) run(
      t.dataset.mission==='chapters'
        ? gaRun('owner_goal_reject',{p_key:t.dataset.k,p_week:t.dataset.period},()=>'تم الرفض')
        : gaRun('owner_goal_reject2',{p_key:t.dataset.k,p_mission:t.dataset.mission,p_period:t.dataset.period},()=>'تم الرفض')
      ,t); }
    else if(a==='gaVoid'){ if(confirm('إلغاء الاعتماد وخصم الكوبونات؟')) run(gaRun('owner_goal_void',{p_id:t.dataset.id,p_reason:'إلغاء اعتماد مهمة'},()=>'تم الإلغاء'),t); }
    // (v9.569) تسميع — منح مباشر
    else if(a==='gtGrant'){ if(confirm(`تعليم التسميع لـ${t.dataset.name}؟ الكوبونات هتصرف فورًا.`)) run(async()=>{
        try{ const r=await api('/rest/v1/rpc/owner_grant_tasmee',{method:'POST',body:{p_profile_id:t.dataset.pid}}); await loadAwards(); say(`تم ✅ اتصرف ${r.coupons} كوبون لـ${r.name}`); paint(); }
        catch(x){ const m=(x.body&&x.body.message)||''; say(m==='already_granted'?'اتصرفله التسميع قبل كده في نفس الفترة.':m==='mission_inactive'?'مهمة التسميع مش مفعّلة دلوقتي.':errMsg(x),true); return; }
      },t); }
    // (v9.564) «أهدافي»
    else if(a==='glSaveSettings') run(async()=>{
      const active=$('#glOn').checked, wa=$('#glWa').value.trim();
      const r=await api('/rest/v1/rpc/owner_save_goal_settings',{method:'POST',body:{p_active:active,p_whatsapp:wa}});
      S.goals.active=!!(r&&r.active); S.goals.whatsapp=(r&&r.whatsapp)||''; say('تم الحفظ ✅'); paint();
    },t);
    else if(a==='glAdd') run(async()=>{
      const err=$('#glErr'); err.textContent='';
      const title=$('#glNTitle').value.trim(), coupons=parseInt($('#glNCoupons').value,10), icon=$('#glNIcon').value, stockRaw=$('#glNStock').value.trim();
      if(!title){ err.textContent='اكتب اسم الهدية.'; return; }
      if(!Number.isFinite(coupons)||coupons<1){ err.textContent='اكتب عدد كوبونات صحيح (١ أو أكتر).'; return; }
      const stock=stockRaw===''?null:parseInt(stockRaw,10);
      if(stock!=null&&(!Number.isFinite(stock)||stock<0)){ err.textContent='الكمية لازم تكون رقم ٠ أو أكتر، أو سيبها فاضية.'; return; }
      const g=await api('/rest/v1/rpc/owner_save_goal_gift',{method:'POST',body:{p_id:null,p_title:title,p_icon:icon,p_coupons:coupons,p_stock:stock,p_active:true,p_sort:S.goals.gifts.length}});
      S.goals.gifts.push(g); say('تمت إضافة الهدية ✅'); paint();
    },t);
    else if(a==='glSaveGift') run(async()=>{
      const row=t.closest('.gl-row'), gid=row.dataset.gid;
      const title=row.querySelector('.glt').value.trim(), coupons=parseInt(row.querySelector('.glc').value,10), icon=row.querySelector('.gli').value, active=row.querySelector('.gla').checked, stockRaw=row.querySelector('.gls').value.trim();
      if(!title||!Number.isFinite(coupons)||coupons<1){ say('بيانات الهدية ناقصة أو غلط.',true); return; }
      const stock=stockRaw===''?null:parseInt(stockRaw,10);
      const cur=S.goals.gifts.find(x=>x.id===gid), sort=cur?cur.sort:0;
      const g=await api('/rest/v1/rpc/owner_save_goal_gift',{method:'POST',body:{p_id:gid,p_title:title,p_icon:icon,p_coupons:coupons,p_stock:stock,p_active:active,p_sort:sort}});
      S.goals.gifts=S.goals.gifts.map(x=>x.id===gid?g:x); say('تم الحفظ ✅'); paint();
    },t);
    else if(a==='grOk'||a==='grNo'||a==='grDone') run(async()=>{   // (v9.581) التأكيد جوه الصفحة
      const q=(S.requests||[]).find(x=>x.id===t.dataset.id), box=t.closest('.gr-row'); if(!q) return;
      if(a==='grOk'&&!t.dataset.sure){ t.dataset.sure='1'; t.textContent=`تأكيد خصم ${q.coupons} كوبون من ${q.student_name}`;
        const c=document.createElement('button'); c.className='btn sec'; c.textContent='إلغاء'; c.onclick=(ev)=>{ ev.stopPropagation(); delete t.dataset.sure; t.textContent='موافقة'; c.remove(); }; t.after(c); return; }
      const body={p_id:q.id}; if(a==='grNo'){ body.p_reason=box.querySelector('input').value.trim(); if(!body.p_reason){ say('اكتب سبب الرفض الأول.'); return; } }
      const fn={grOk:'owner_approve_gift_request',grNo:'owner_reject_gift_request',grDone:'owner_deliver_gift_request'}[a];
      try{ await api('/rest/v1/rpc/'+fn,{method:'POST',body}); }catch(x){ say('ما اتنفذش: ممكن الرصيد مش كفاية، أو الكمية خلصت، أو الطلب اتغير.'); return; }
      say('تم ✅'); await load();
    },t);
    else if(a==='rdSave'||a==='rdOk'||a==='rdNo') run(async()=>{   // (v9.583)
      let fn='owner_save_mission_round', body;
      if(a==='rdSave'){ const box=t.closest('.rd-form'), p={}; box.querySelectorAll('input').forEach(x=>p[x.name]=x.type==='checkbox'?x.checked:Number(x.value)); body={p_mission:box.dataset.m,p}; }
      else{ const r=S.rounds.ready[t.dataset.i]; if(!t.dataset.sure){ t.dataset.sure='1'; t.textContent=a==='rdOk'?`تأكيد صرف ${r.coupons} كوبون`:'تأكيد الرفض (العد من الصفر)'; return; }
        fn='owner_decide_mission_round'; body={p_key:r.key,p_mission:r.mission,p_ok:a==='rdOk'}; }
      try{ await api('/rest/v1/rpc/'+fn,{method:'POST',body}); }catch(x){ say('ما اتنفذش: راجع الأرقام (المضاعف من 1 لـ 5، والحد الأقصى مش أقل من البداية) أو النت.'); return; }
      say('تم ✅'); await load();
    },t);
    else if(a==='glImgDel') glSetImage(t.closest('.gl-row').dataset.gid,null);
    else if(a==='glDelGift') run(async()=>{
      const row=t.closest('.gl-row'), gid=row.dataset.gid, title=(S.goals.gifts.find(x=>x.id===gid)||{}).title||'';
      if(!confirm(`حذف هدية «${title}» نهائياً من الخط؟`)) return;
      await api('/rest/v1/rpc/owner_delete_goal_gift',{method:'POST',body:{p_id:gid}});
      S.goals.gifts=S.goals.gifts.filter(x=>x.id!==gid); say('تم الحذف ✅'); paint();
    },t);
    // (v9.585) «رحلة الكنوز»
    else if(a==='trxSave') run(async()=>{
      const f=S.trx.form, info=S.trx.info, bad=trxFormError(f);
      if(bad){ trxSay(bad,true); return; }
      if(info.unfinished>0&&trxWillClose(f,info.today)&&!confirm(`فيه ${info.unfinished} لسه ما خلصوش، والحفظ ده هيقفل عليهم. تكمّل؟`)) return;
      try{ trxSetInfo(await rpc('owner_treasure_save',{p_visible:f.visible,p_start:f.start||null,p_end:f.end||null})); }
      catch(x){ trxSay(trxErr(x),true); return; }
      await trxReload(); trxSay('تم الحفظ ✅');
    },t);
    else if(a==='trxBooks'){   // (v9.588) من غير إعادة رسم عشان الحركة تبقى ناعمة
      trxBooksOpen=!trxBooksOpen; t.closest('.trxb').classList.toggle('open',trxBooksOpen); t.setAttribute('aria-expanded',trxBooksOpen); }
    else if(a==='trxBooksAll'||a==='trxBooksNone'){ S.trx.sel=a==='trxBooksAll'?[...root.querySelectorAll('.trx-book')].map(x=>x.value):[]; trxCheck(S.trx.raw); }
    else if(a==='trxPasted'){ S.trx.pasteOpen=true; trxCheck($('#trxPaste').value); }
    else if(a==='trxUpload') run(async()=>{
      const d=S.trx.draft; if(!d||d.errors.length) return;
      if(!confirm(`رفع ${d.questions.length} سؤال؟ الأسئلة القديمة في الامتحان ده هتتبدل.`)) return;
      try{ trxSetInfo(await rpc('owner_treasure_upload',{p_books:S.trx.sel,p_questions:d.questions,p_verses:d.verses})); }
      catch(x){ trxSay(trxErr(x),true); return; }
      S.trx.draft=null; S.trx.raw=''; trxSay(`اترفع ✅ ${d.questions.length} سؤال`);
    },t);
    else if(a==='trxReload') run(async()=>{ await trxReload(); trxSay('اتحدّثت ✅'); },t);
    else if(a==='trxOk') run(async()=>{
      const r=(S.trx.rows||[]).find(x=>x.id===t.dataset.id); if(!r) return;
      if(!confirm(`اعتماد ${r.tier} كوبون لـ ${r.name}؟`)) return;
      let msg=`تم الاعتماد ✅ (${r.tier} كوبون)`, bad=false;
      try{ await rpc('owner_treasure_approve',{p_attempt:r.id}); }catch(x){ msg=trxErr(x); bad=true; }
      await trxReload(); trxSay(msg,bad);
    },t);
    else if(a==='trxAll') run(async()=>{
      await trxReload();
      const l=trxEligible(S.trx.rows);
      if(!l.length){ trxSay('مفيش حد مستني اعتماد.'); return; }
      if(!confirm(`اعتماد ${l.length} بإجمالي ${l.reduce((s,x)=>s+x.tier,0)} كوبون؟`)) return;
      let n=0, sum=0, fail='';
      for(const r of l){
        try{ await rpc('owner_treasure_approve',{p_attempt:r.id}); n++; sum+=r.tier; }
        catch(x){ if(x.body&&x.body.message==='already_approved') continue; fail=`وقف عند «${r.name}»: ${trxErr(x)}`; break; }
      }
      await trxReload(); trxSay(`تم اعتماد ${n} (${sum} كوبون)${fail?' — '+fail:' ✅'}`,!!fail);
    },t);
    else if(a==='trxNew') run(async()=>{
      await trxReload();
      const u=S.trx.info.unfinished;
      if(!confirm(`امتحان جديد؟ هيبدأ فاضي ومخفي.${u?`\n⚠️ فيه ${u} لسه ما خلصوش: مش هيكملوا، ونتيجتهم الجزئية تتعتمد.`:''}`)) return;
      if(!confirm('تأكيد نهائي: ابدأ امتحان جديد؟')) return;
      await rpc('owner_treasure_new',{}); S.trx.draft=null; S.trx.raw='';
      await trxReload(); trxSay('اتعمل امتحان جديد ✅ ارفع الأسئلة وحدد التواريخ.');
    },t);
  });
  root.addEventListener('input',(e)=>{   // (v9.552) معاينة حيّة بلا حفظ
    if(e.target.id!=='bnrUrl'&&e.target.id!=='bnrOn') return;
    const url=$('#bnrUrl').value.trim()||BANNER_DEFAULT, on=$('#bnrOn').checked;
    const img=$('#bnrPrev'), shade=$('#bnrShade');
    if(img){ img.src=url; img.style.display=on?'block':'none'; }
    if(shade) shade.style.display=on?'block':'none';
  });
  paint(); await load();
}
