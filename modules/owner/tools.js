// أدوات المالك (v9.6): نسخة احتياطية كاملة + ترقية الصفوف آخر السنة + (v9.24) زر تنشيط Supabase يدوياً. للمالك فقط (الحماية الفعلية: RLS + promote_grades).
import {api,all,errMsg,fmt,dayDiff,SB} from '../../js/sapi.js';
import {esc} from '../../js/consts.js';
import {ICON_SET,iconHtml,imgFallback,en as glEn,okImage,photoHtml,shrinkImage,reqRowsHtml,ownerRoundsHtml} from '../me/goals.js';   // (v9.564) «أهدافي»: نفس قائمة الأيقونات المسموحة
import {ownerHtml as msHtml,readOwner as msRead,checkSave as msCheck,awardsHtml as gaHtml,bulkItems as gaBulk,filterPending as gaFilter,tasmeeHtml as gtHtml} from '../me/missions.js';   // (v9.566 + v9.569 تسميع)
import {achieved as trAchieved,totalCoupons as trTotal} from '../me/treasures.js';   // (v9.573) «رحلة الكنوز» — منطق المعاينة فقط هنا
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
// (v9.573) «رحلة الكنوز» — محرر المحطات: صف واحد لكل محطة (اسم/عدد إصحاحات/كوبونات/إظهار) — بدون زر حذف (الحذف ممنوع سيرفريًا، الإخفاء فقط)
function trListHtml(items){
  if(!items.length) return '<p class="hint">لسه مفيش محطات مضافة.</p>';
  return items.map(it=>`
    <div class="row tr-row" data-tid="${esc(it.id)}" style="display:block;margin-bottom:10px">
      <div class="fld"><label>اسم المحطة</label><input class="trt" value="${esc(it.title)}" maxlength="80"></div>
      <div class="fld"><label>عدد الإصحاحات المطلوب (من تاريخ البداية)</label><input class="trn" type="number" min="1" step="1" dir="ltr" value="${it.need}"></div>
      <div class="fld"><label>الكوبونات</label><input class="trc" type="number" min="0" step="1" dir="ltr" value="${it.coupons}"></div>
      <label style="display:flex;align-items:center;gap:8px;margin:6px 0"><input class="tra" type="checkbox" ${it.active!==false?'checked':''}> ظاهرة للمخدومين</label>
      <button class="btn sec" style="${SB}" data-a="trSaveItem">حفظ</button>
    </div>`).join('');
}
// (v9.573) «رحلة الكنوز» — مودال معاينة «مين يستحق كام» (نفس نمط .wg-back/.wg-sheet الموجودين في css/app.css لمحفظة الكوبونات — صفر CSS جديد)
function trRowHtml(row,items){
  const got=trAchieved(items,row.chapters), total=trTotal(got);
  const list=got.length?'<ul style="margin:4px 0 0;padding-right:18px">'+got.map(x=>`<li>${esc(x.title)} (🪙 ${glEn(x.coupons)})</li>`).join('')+'</ul>':'<p class="hint">لسه مفيش كنز اتحقق.</p>';
  return `<div class="row" style="border-top:1px solid var(--bg-3);padding:8px 0">
    <b>${esc(row.student_name)}</b> <small>${esc(row.grade||'')}</small>${row.suspect?' <span class="gl-tag gl-locked">⚠️ اسم مكرر</span>':''}
    <p class="hint">📖 ${glEn(row.chapters)} إصحاح${row.accounts>1?' (على '+glEn(row.accounts)+' حساب)':''} · 🪙 إجمالي ${glEn(total)} كوبون</p>${list}</div>`;
}
function openTrPreview(rows,items){
  if(document.querySelector('.tr-ovl')) return;
  const ov=document.createElement('div'); ov.className='tr-ovl';
  const body=(rows&&rows.length)?rows.map(r=>trRowHtml(r,items)).join(''):'<p class="hint">مفيش حد وصل لأي محطة لحد دلوقتي.</p>';
  ov.innerHTML=`<div class="wg-back" data-a="trClose"></div><div class="wg-sheet" role="dialog" aria-modal="true">
    <div class="wg-top"><span><b>👁️ معاينة — مين يستحق كام</b></span><button class="wg-pill" data-a="trClose" aria-label="إغلاق">✖</button></div>
    ${body}</div>`;
  ov.addEventListener('click',(e)=>{ if(e.target.closest('[data-a="trClose"]')) ov.remove(); });
  document.body.appendChild(ov);
}
export async function mount(el,{role}={}){
  if(role!=='owner'){ el.innerHTML='<div class="ph">هذه الصفحة للمالك فقط.</div>'; return; }
  const S={profiles:[],last:'',busy:false,banner:{url:'',enabled:false},goals:{active:false,whatsapp:'',gifts:[]},missions:null,pending:null,history:[],tasmeeProfiles:[],treasures:{active:false,start:'',items:[],rev:0}};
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
  // (v9.573) «رحلة الكنوز» — إعدادات + محطات + معاينة (بدون صرف لسه — مؤجل 3د)
  const trBlock=()=>`<div class="card2"><b>🏆 رحلة الكنوز</b>
      <p class="hint">محطات عامة على إجمالي الإصحاحات المحلولة (أول محاولة) من تاريخ البداية. الحذف غير متاح — الإخفاء فقط («ظاهرة للمخدومين»).</p>
      <label style="display:flex;align-items:center;gap:8px;margin:8px 0"><input id="trOn" type="checkbox" ${S.treasures.active?'checked':''}> «رحلة الكنوز» شغّالة أمام المخدومين</label>
      <div class="fld"><label for="trStart">تاريخ البداية (يُحسب منه)</label><input id="trStart" type="date" value="${esc(S.treasures.start||'')}" dir="ltr"></div>
      <button class="btn" style="${SB}" data-a="trSaveSettings">حفظ</button>
      <h4 style="margin:16px 0 6px">المحطات (${glEn(S.treasures.items.length)})</h4>
      <div id="trList">${trListHtml(S.treasures.items)}</div>
      <h4 style="margin:16px 0 6px">إضافة محطة جديدة</h4>
      <div class="fld"><label for="trNTitle">اسم المحطة</label><input id="trNTitle" maxlength="80"></div>
      <div class="fld"><label for="trNNeed">عدد الإصحاحات المطلوب</label><input id="trNNeed" type="number" min="1" step="1" dir="ltr"></div>
      <div class="fld"><label for="trNCoupons">الكوبونات</label><input id="trNCoupons" type="number" min="0" step="1" dir="ltr"></div>
      <div id="trErr" class="err"></div>
      <button class="btn" style="${SB}" data-a="trAdd">إضافة المحطة</button>
      <h4 style="margin:16px 0 6px">معاينة</h4>
      <p class="hint">مين يستحق إيه دلوقتي — بدون أي صرف.</p>
      <button class="btn sec" style="${SB}" data-a="trPreview">👁️ معاينة</button></div>`;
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
      try{ const g=await api('/rest/v1/rpc/owner_get_goal_treasures',{method:'POST',body:{}}); if(g) S.treasures={active:!!g.active,start:g.start||'',items:Array.isArray(g.items)?g.items:[],rev:g.rev||0}; }catch(x){}   // (v9.573) فشل جلب الكنوز لا يوقف باقي الصفحة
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
  // (v9.573) حفظ «رحلة الكنوز» + تعافي من rev قديم (نفس فكرة msSave) — تُستخدم في الثلاث حالات (الإعدادات/إضافة/تعديل محطة)
  async function trSave(body){
    try{
      const r=await api('/rest/v1/rpc/owner_save_goal_treasures',{method:'POST',body:{p_config:{...body,rev:S.treasures.rev}}});
      S.treasures={active:!!r.active,start:r.start||'',items:Array.isArray(r.items)?r.items:[],rev:r.rev}; return true;
    }catch(x){
      if(!x.body||x.body.message!=='stale_config') throw x;
      const r=await api('/rest/v1/rpc/owner_get_goal_treasures',{method:'POST',body:{}});
      S.treasures={active:!!r.active,start:r.start||'',items:Array.isArray(r.items)?r.items:[],rev:r.rev||0};
      paint(); say('الإعدادات اتغيرت من صفحة أو جهاز تاني. حدّثتها لك — راجع وعدّل تاني.',true); return false;
    }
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
    // (v9.573) «رحلة الكنوز»
    else if(a==='trSaveSettings') run(async()=>{
      const active=$('#trOn').checked, start=$('#trStart').value||null;
      if(await trSave({active,start,items:S.treasures.items})){ say('تم الحفظ ✅'); paint(); }
    },t);
    else if(a==='trAdd') run(async()=>{
      const err=$('#trErr'); err.textContent='';
      const title=$('#trNTitle').value.trim(), need=parseInt($('#trNNeed').value,10), coupons=parseInt($('#trNCoupons').value,10);
      if(!title){ err.textContent='اكتب اسم المحطة.'; return; }
      if(!Number.isFinite(need)||need<1){ err.textContent='اكتب عدد إصحاحات صحيح (١ أو أكتر).'; return; }
      if(!Number.isFinite(coupons)||coupons<0){ err.textContent='اكتب عدد كوبونات صحيح (٠ أو أكتر).'; return; }
      const items=[...S.treasures.items,{title,need,coupons,active:true}];
      if(await trSave({active:S.treasures.active,start:S.treasures.start||null,items})){ say('تمت إضافة المحطة ✅'); paint(); }
    },t);
    else if(a==='trSaveItem') run(async()=>{
      const row=t.closest('.tr-row'), tid=row.dataset.tid;
      const title=row.querySelector('.trt').value.trim(), need=parseInt(row.querySelector('.trn').value,10),
            coupons=parseInt(row.querySelector('.trc').value,10), active=row.querySelector('.tra').checked;
      if(!title||!Number.isFinite(need)||need<1||!Number.isFinite(coupons)||coupons<0){ say('بيانات المحطة ناقصة أو غلط.',true); return; }
      const items=S.treasures.items.map(x=>x.id===tid?{id:tid,title,need,coupons,active}:x);
      if(await trSave({active:S.treasures.active,start:S.treasures.start||null,items})){ say('تم الحفظ ✅'); paint(); }
    },t);
    else if(a==='trPreview') run(async()=>{
      const rows=await api('/rest/v1/rpc/owner_preview_goal_treasures',{method:'POST',body:{}});
      openTrPreview(rows,S.treasures.items);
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
