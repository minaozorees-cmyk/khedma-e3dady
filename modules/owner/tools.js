// أدوات المالك (v9.6): نسخة احتياطية كاملة + ترقية الصفوف آخر السنة + (v9.24) زر تنشيط Supabase يدوياً. للمالك فقط (الحماية الفعلية: RLS + promote_grades).
import {api,all,errMsg,fmt,dayDiff,SB} from '../../js/sapi.js';
import {esc} from '../../js/consts.js';
import {ICON_SET,iconHtml,imgFallback,en as glEn} from '../me/goals.js';   // (v9.564) «أهدافي»: نفس قائمة الأيقونات المسموحة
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
function glListHtml(gifts){   // (v9.564) صف تعديل لكل هدية: العنوان/الكوبونات/الأيقونة/الكمية/التفعيل + حفظ/حذف
  if(!gifts.length) return '<p class="hint">لسه مفيش هدايا مضافة.</p>';
  return [...gifts].sort((a,b)=>a.coupons-b.coupons).map(g=>`
    <div class="row gl-row" data-gid="${esc(g.id)}" style="display:block;margin-bottom:10px">
      <div class="fld"><label>اسم الهدية</label><input class="glt" value="${esc(g.title)}" maxlength="80"></div>
      <div class="fld"><label>الكوبونات</label><input class="glc" type="number" min="1" step="1" dir="ltr" value="${g.coupons}"></div>
      <div class="fld"><label>الأيقونة</label><select class="gli">${ICON_SET.map(k=>`<option value="${k}" ${k===g.icon?'selected':''}>${esc(GL_ICON_LABEL[k]||k)}</option>`).join('')}</select>${glPick(ICON_SET.includes(g.icon)?g.icon:'gift')}</div>
      <div class="fld"><label>الكمية (فاضي = غير محدودة)</label><input class="gls" type="number" min="0" step="1" dir="ltr" value="${g.stock==null?'':g.stock}"></div>
      <label style="display:flex;align-items:center;gap:8px;margin:6px 0"><input class="gla" type="checkbox" ${g.active!==false?'checked':''}> ظاهرة للمخدومين</label>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sec" style="${SB}" data-a="glSaveGift">حفظ</button><button class="x" style="${SB}" data-a="glDelGift">🗑️ حذف نهائي</button></div>
    </div>`).join('');
}
export async function mount(el,{role}={}){
  if(role!=='owner'){ el.innerHTML='<div class="ph">هذه الصفحة للمالك فقط.</div>'; return; }
  const S={profiles:[],last:'',busy:false,banner:{url:'',enabled:false},goals:{active:false,whatsapp:'',gifts:[]},missions:null,pending:null,history:[],tasmeeProfiles:[]};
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
        <div id="glList">${glListHtml(S.goals.gifts)}</div>
        <h4 style="margin:16px 0 6px">إضافة هدية جديدة</h4>
        <div class="fld"><label for="glNTitle">اسم الهدية</label><input id="glNTitle" maxlength="80"></div>
        <div class="fld"><label for="glNCoupons">عدد الكوبونات المطلوب</label><input id="glNCoupons" type="number" min="1" step="1" dir="ltr"></div>
        <div class="fld"><label for="glNIcon">الأيقونة</label><select id="glNIcon">${ICON_SET.map(k=>`<option value="${k}">${esc(GL_ICON_LABEL[k]||k)}</option>`).join('')}</select>${glPick(ICON_SET[0])}</div>
        <div class="fld"><label for="glNStock">الكمية المتاحة (سيبها فاضية = غير محدودة)</label><input id="glNStock" type="number" min="0" step="1" dir="ltr"></div>
        <div id="glErr" class="err"></div>
        <button class="btn" style="${SB}" data-a="glAdd">إضافة الهدية</button></div>
      <div data-gl="ms">${msHtml(S.missions,SB)}</div>
      <div data-gl="ga">${gaBlock()}</div>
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
    bar.innerHTML=[['gifts','خط الهدايا'],['ms','المهمات'],['ga','اعتماد المهمات'+(n?` (${n})`:'')]].map(([k,l])=>`<button data-a="glTab" data-g="${k}" style="font-size:.8rem;padding:9px 4px">${l}</button>`).join('');
    root.prepend(bar); showGl();
  }
  function showGl(){   // إخفاء/إظهار بس، عشان اللي اتكتب ومتحفظش ما يضيعش
    root.querySelectorAll('[data-gl]').forEach(n=>{ n.style.display=n.dataset.gl===glTab?'':'none'; });
    root.querySelectorAll('[data-a="glTab"]').forEach(b=>b.classList.toggle('on',b.dataset.g===glTab));
  }
  const gaBlock=()=>gaHtml(S.pending,S.history,SB,gaTab,gtHtml(S.missions,S.tasmeeProfiles,SB));   // (v9.572)
  imgFallback(root);
  root.addEventListener('change',(e)=>{ if(e.target.matches('.gli,#glNIcon')) glMark(e.target); });
  async function load(){
    try{
      S.profiles=await all('/rest/v1/profiles?select=id,grade,deleted_at,archived_at&order=id.asc');
      const m=await api('/rest/v1/app_meta?select=value&key=eq.last_promotion'); S.last=(m&&m[0]&&m[0].value)||'';
      try{ const b=await api('/rest/v1/rpc/get_header_banner',{method:'POST',body:{}}); if(b) S.banner={url:b.url||'',enabled:!!b.enabled}; }catch(x){}   // (v9.552) فشل جلب البانر لا يوقف باقي الصفحة
      try{ const g=await api('/rest/v1/rpc/owner_get_goals',{method:'POST',body:{}}); if(g) S.goals={active:!!g.active,whatsapp:g.whatsapp||'',gifts:Array.isArray(g.gifts)?g.gifts:[]}; }catch(x){}   // (v9.564) فشل جلب أهدافي لا يوقف باقي الصفحة
      try{ S.missions=await api('/rest/v1/rpc/owner_get_goal_missions',{method:'POST',body:{}}); }catch(x){}   // (v9.566)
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
    else if(a==='glDelGift') run(async()=>{
      const row=t.closest('.gl-row'), gid=row.dataset.gid, title=(S.goals.gifts.find(x=>x.id===gid)||{}).title||'';
      if(!confirm(`حذف هدية «${title}» نهائياً من الخط؟`)) return;
      await api('/rest/v1/rpc/owner_delete_goal_gift',{method:'POST',body:{p_id:gid}});
      S.goals.gifts=S.goals.gifts.filter(x=>x.id!==gid); say('تم الحذف ✅'); paint();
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
