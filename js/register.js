// شاشة الدخول الأول للمخدوم: تسجيل جديد / استرجاع بالكود
import * as A from './auth.js';
import * as ACC from './accounts.js';
import {needsInstall,askPersist} from './persist.js';   // (v9.493)
import {SERVANT_PHONE} from './consts.js';   // (v9.525)
const GRADES=['الأول الإعدادي','الثاني الإعدادي','الثالث الإعدادي'];
const esc=(s)=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

export function validate(d){
  const e={};
  if(d.name.trim().split(/\s+/).filter(w=>w.length>1).length<2) e.name='اكتب الاسم كاملاً (اسمين على الأقل)';
  const ph=(v)=>/^(?:\+?20)?0?1[0125]\d{8}$/.test(A.normPhone(v));
  if(!ph(d.phone)) e.phone='رقم موبايل مصري غير صحيح';
  if(!d.grade) e.grade='اختر الصف';
  if(!d.gender) e.gender='اختر الجنس';
  if(d.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email.trim())) e.email='إيميل غير صحيح';
  // v9.2: ولي الأمر (الاسم والرقم) اختياري؛ لو كُتب يُفحص
  if(d.guardianName.trim() && d.guardianName.trim().split(/\s+/).filter(w=>w.length>1).length<2) e.guardianName='اكتب اسم ولي الأمر كاملاً';
  if(d.guardianPhone.trim() && !ph(d.guardianPhone)) e.guardianPhone='رقم موبايل مصري غير صحيح';
  return e;
}
function field(id,label,inner,opt){ return `<div class="fld"><label for="${id}">${label}${opt?' <small>(اختياري)</small>':''}</label>${inner}<div class="err" id="e_${id}"></div></div>`; }

export function showGate(root,done,opts={}){
  root.innerHTML=`<div class="gate"><div class="tabs2"><button id="tNew" class="on">تسجيل جديد</button><button id="tRes">عندي كود</button></div><div id="gBody"></div>${opts.onBack?'<button class="btn sec" id="gBack">رجوع</button>':''}</div>`;
  if(opts.onBack) root.querySelector('#gBack').onclick=opts.onBack;
  const body=root.querySelector('#gBody'), tN=root.querySelector('#tNew'), tR=root.querySelector('#tRes');
  const tab=(w)=>{ tN.classList.toggle('on',w==='n'); tR.classList.toggle('on',w==='r'); (w==='n'?renderNew:renderRes)(); };
  tN.onclick=()=>tab('n'); tR.onclick=()=>tab('r');

  function renderNew(){
    const iosWarn=needsInstall()?'<div class="warn" id="iosw">📲 على الآيفون: ثبّت التطبيق الأول (زر المشاركة ⬆️ ← «إضافة إلى الشاشة الرئيسية»)، وافتحه من الأيقونة وسجّل منه. لو سجّلت من هنا هتضطر تسجّل تاني من الأيقونة.</div>':'';
    body.innerHTML=`${iosWarn}<p class="hint">سجّل بياناتك مرة واحدة. بعد التسجيل ستحصل على كود استرجاع، احتفظ به.</p>
    <p class="hint" id="again">سجّلت قبل كده؟ ما تسجّلش تاني: اضغط «عندي كود». ولو ضاع منك الكود اطلبه من خادمك.</p>
    ${field('name','الاسم كاملاً','<input id="name" autocomplete="off" placeholder="الاسم الثلاثي">')}
    ${field('phone','تليفونك','<input id="phone" type="tel" inputmode="tel" dir="ltr" autocomplete="off">')}
    ${field('grade','الصف',`<select id="grade"><option value="">اختر…</option>${GRADES.map(g=>`<option>${g}</option>`).join('')}</select>`)}
    ${field('gender','الجنس','<select id="gender"><option value="">اختر…</option><option value="ولد">ولد</option><option value="بنت">بنت</option></select>')}
    ${field('email','الإيميل','<input id="email" type="email" dir="ltr" autocomplete="off">',1)}
    ${field('guardianName','اسم ولي الأمر','<input id="guardianName" autocomplete="off">',1)}
    ${field('guardianPhone','تليفون ولي الأمر','<input id="guardianPhone" type="tel" inputmode="tel" dir="ltr" autocomplete="off">',1)}
    <div class="warn" id="gateErr" style="display:none"></div>
    <button class="btn" id="go">تسجيل</button>`;
    body.querySelector('#go').onclick=async()=>{
      const d={}; ['name','phone','grade','gender','email','guardianName','guardianPhone'].forEach(k=>d[k]=body.querySelector('#'+k).value);
      const er=validate(d);
      body.querySelectorAll('.err').forEach(x=>x.textContent='');
      for(const k in er) body.querySelector('#e_'+k).textContent=er[k];
      if(Object.keys(er).length){ const f=body.querySelector('.err:not(:empty)'); f&&f.scrollIntoView({block:'center'}); return; }
      const go=body.querySelector('#go'), gerr=body.querySelector('#gateErr');
      if(gerr){ gerr.style.display='none'; gerr.innerHTML=''; }
      // (v9.525) ١) فحص محلي: نفس الاسم + نفس الصف على هذا الجهاز؟ ← يدخل على حسابه (من غير أي طلب للمالك)
      const mine=A.localDup(await ACC.allProfiles(),d.name,d.grade);
      if(mine){ showLocalDup(d); return; }
      askPersist();   // (v9.493) من ضغطة المخدوم نفسها، وقبل ما نحفظ الحساب
      // (v9.525) ٢) فحص السيرفر (الاسم + الصف على جهاز تاني؟). الزرار بيتعطّل أثناء الفحص بس؛ لو فشل بيرجع شغّال والمخدوم بيضغط «تسجيل» تاني بنفسه (مفيش إعادة محاولة تلقائية)
      if(go) go.disabled=true;
      let g; try{ g=await A.dupGate({name:d.name.trim(),grade:d.grade,phone:A.normPhoneEG(d.phone)}); }catch(e){ g={state:'unavailable'}; }
      if(go) go.disabled=false;
      await afterGate(d,g);
    };
  }
  // (v9.525) نتيجة البوابة: free/skip ← تسجيل عادي | approved ← تسجيل بموافقة المالك | pending ← انتظار | rejected ← استرجع بالكود | unavailable ← وقف
  async function afterGate(d,g){
    const st=g&&g.state;
    if(st==='free'||st==='skip') return finish(d);
    if(st==='approved') return finish(d,g.id);
    if(st==='pending'||st==='rejected') return showDupWait(d,g);
    const gerr=body.querySelector('#gateErr');
    const msg=`تعذّر التحقق من البيانات دلوقتي. من فضلك كلم الخادم المسؤول عنك عشان يسجلك. ${phoneLink()}`;
    if(gerr){ gerr.innerHTML=msg; gerr.style.display=''; gerr.scrollIntoView&&gerr.scrollIntoView({block:'center'}); }
  }
  const phoneLink=()=>`<a href="tel:${SERVANT_PHONE.replace(/\D/g,'')}" dir="ltr">${esc(SERVANT_PHONE)}</a>`;
  async function finish(d,reqId){
    let p; try{ p=await A.register(d); }catch(e){ const m=body.querySelector('#e_name'); if(m) m.textContent=e&&e.message==='full'?'وصلت للحد الأقصى (٣ حسابات) على هذا الجهاز.':'تعذّر التسجيل، جرّب تاني.'; return; }
    if(reqId) A.dupConsume(reqId).catch(()=>{});   // موافقة المالك اتستخدمت: نعلّمها مستهلكة (best-effort)
    showCode(p);
  }
  // (v9.525) حساب محلي بنفس الاسم + الصف: ننقله لـ«عندي كود» والاسم متعبّي (بدون طلب للمالك)
  function showLocalDup(d){
    body.innerHTML=`<div class="warn">إنت عندك حساب بنفس الاسم ده على الجهاز.</div>
      <button class="btn" id="goLocal">اضغط هنا للدخول عليه</button>
      <button class="btn sec" id="backNew">رجوع</button>`;
    body.querySelector('#goLocal').onclick=()=>{ tab('r'); const rn=body.querySelector('#rn'); if(rn) rn.value=d.name.trim(); };
    body.querySelector('#backNew').onclick=()=>tab('n');
  }
  // (v9.525) الاسم+الصف موجودين على السيرفر: طلب للمالك (معلّق/مرفوض). «تحقق من الرد» بيسأل البوابة تاني (نفس الطلب، مش طلب جديد)
  function showDupWait(d,g){
    const rej=g.state==='rejected', exp=!rej&&g.expired;
    body.innerHTML=`<div class="warn">${rej
      ?'الاسم ده متسجّل قبل كده، والمالك ما وافقش على حساب جديد. استرجع حسابك بالكود.'
      :exp?`طلبك معلّق، كلّم الخادم المسؤول عنك. ${phoneLink()}`
      :'الاسم ده متسجّل قبل كده. لو ده حسابك، اطلب كود الاسترجاع من خادمك. أو استنى موافقة المالك على حساب جديد.'}</div>
      <button class="btn" id="goCode">عندي كود</button>
      ${rej?'':'<button class="btn sec" id="recheck">تحقق من الرد</button>'}
      <div class="err" id="rcErr"></div>
      <button class="btn sec" id="backNew">رجوع</button>`;
    body.querySelector('#goCode').onclick=()=>{ tab('r'); const rn=body.querySelector('#rn'); if(rn) rn.value=d.name.trim(); };
    body.querySelector('#backNew').onclick=()=>tab('n');
    const rc=body.querySelector('#recheck');
    if(rc) rc.onclick=async()=>{
      rc.disabled=true;
      let r; try{ r=await A.dupGate({name:d.name.trim(),grade:d.grade,phone:A.normPhoneEG(d.phone)}); }catch(e){ r={state:'unavailable'}; }
      if(r.state==='unavailable'){ rc.disabled=false; const e=body.querySelector('#rcErr'); if(e) e.textContent='تعذّر التحقق دلوقتي، جرّب بعد شوية.'; return; }
      await afterGate(d,r);   // approved ← تسجيل | rejected/pending ← تحديث الشاشة | free ← تسجيل عادي
    };
  }
  const lockFlow=()=>{ const t=root.querySelector('.tabs2'); if(t) t.style.display='none'; const g=root.querySelector('#gBack'); if(g) g.style.display='none'; }; // بعد إنشاء الحساب: لا رجوع/تبديل تبويب وسط الخطوات
  function showCode(p){
    lockFlow();
    body.innerHTML=`<div class="done"><h2>تم التسجيل ✅</h2><p>كود الاسترجاع الخاص بك:</p>
      <div class="code" id="rc">${esc(p.code)}</div><button class="btn sec" id="cp">نسخ الكود</button>
      <a class="btn sec" id="wa" target="_blank" rel="noopener" style="display:block;text-align:center;text-decoration:none" href="https://wa.me/?text=${encodeURIComponent('كود استرجاع حسابي في خدمة إعدادي: '+p.code+'\nالاسم: '+p.name)}">📲 ابعت الكود لنفسك على واتساب</a>
      <p class="warn">اكتب الكود في مكان آمن (أو صوّر الشاشة). لو فقدت جهازك أو غيّرت التطبيق ستحتاجه مع اسمك لاسترجاع حسابك. ما تسجّلش تاني بنفس الاسم.</p>
      <button class="btn" id="ok">متابعة</button></div>`;
    body.querySelector('#cp').onclick=()=>{ try{ navigator.clipboard.writeText(p.code); body.querySelector('#cp').textContent='تم النسخ'; }catch(e){} };
    body.querySelector('#ok').onclick=()=>offerPin(p);
  }
  // (v9.40) لو على الجهاز أكثر من مخدوم نعرض وضع رقم سري (اختياري) قبل المتابعة
  function offerPin(p){
    if(ACC.count()<2||!ACC.pinSupported()||ACC.hasPin(p.id)) return done();
    lockFlow();
    const IN='type="password" inputmode="numeric" maxlength="4" dir="ltr" autocomplete="off" style="text-align:center;letter-spacing:8px;font-size:1.3rem"';
    body.innerHTML=`<div class="done"><h2>🔒 رقم سري</h2><p class="hint">على الجهاز أكتر من مخدوم. اختار رقماً من ٤ أرقام عشان محدش يدخل على حسابك. (اختياري، وتقدر تضبطه بعدين من صفحة «أنا»)</p>
      ${field('pn1','الرقم السري',`<input id="pn1" ${IN}>`)}${field('pn2','أعد كتابته',`<input id="pn2" ${IN}>`)}
      <button class="btn" id="pns">حفظ الرقم</button><button class="btn sec" id="pnk">تخطّي</button></div>`;
    body.querySelector('#pnk').onclick=()=>done();
    body.querySelector('#pns').onclick=async()=>{
      const a=ACC.validPin(body.querySelector('#pn1').value), b=ACC.validPin(body.querySelector('#pn2').value), e=body.querySelector('#e_pn1');
      if(!a){ e.textContent='الرقم لازم يكون ٤ أرقام.'; return; }
      if(a!==b){ e.textContent='الرقمان غير متطابقين.'; return; }
      if(!(await ACC.setPin(p.id,a))){ e.textContent='تعذّر حفظ الرقم على هذا المتصفح.'; return; }
      done();
    };
  }
  function renderRes(){
    body.innerHTML=`<p class="hint">أدخل اسمك وكود الاسترجاع.</p>
    ${field('rn','الاسم كاملاً','<input id="rn" autocomplete="off">')}
    ${field('rc','الكود','<input id="rc" dir="ltr" maxlength="8" autocomplete="off" style="text-transform:uppercase;letter-spacing:3px">')}
    <div class="err" id="rerr"></div><button class="btn" id="rgo">استرجاع</button>`;
    body.querySelector('#rgo').onclick=async()=>{
      const r=await A.restore(body.querySelector('#rn').value,body.querySelector('#rc').value), m=body.querySelector('#rerr');
      if(r.ok) return offerPin(r.profile);
      m.textContent=({
        nolocal:'الاسترجاع على جهاز جديد يحتاج الاتصال بالسيرفر.',
        offline:'مفيش اتصال بالنت. جرّب تاني لما يرجع.',
        locked:'محاولات كتير غلط. استنى ساعة وجرّب تاني.',
        full:'وصلت للحد الأقصى (٣ حسابات) على هذا الجهاز. أزل حساباً من صفحة «أنا» الأول.',
        unavailable:'الخدمة مش متاحة دلوقتي. جرّب بعد شوية.'
      })[r.reason]||'الاسم أو الكود غير صحيح.';
    };
  }
  tab(opts.initial==='r'?'r':'n');
}
