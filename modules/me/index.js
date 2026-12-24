import * as A from '../../js/auth.js';
import * as B from '../../js/backup.js';
import * as db from '../../js/db.js';
import * as ACC from '../../js/accounts.js';
import * as SY from '../../js/sync.js';
import * as D from '../../js/dates.js';
import * as IB from '../../js/inbox.js';
import * as LIB from '../../js/library.js';
import * as R from '../../js/results.js';
import * as EX from '../../js/exam-session.js';
import {loadAll} from '../../js/books.js';
import * as AC from '../../js/access.js';
import {computeBadges} from '../../js/badges.js';   // (v9.502)
import * as CE from '../../js/celebrate.js';
import * as PUSH from '../../js/push.js';
import {esc} from '../../js/consts.js';
import {APP_VERSION} from '../../js/version.js';   // (v9.497)
import {mountTop3} from './top3.js';   // (v9.523) الثلاثة الأوائل + تقدمي
import {mountCoupons} from './wallet.js';   // (v9.549) رصيد الكوبونات
import {mountGoals} from './goals.js';   // (v9.564) «أهدافي»: خط الهدايا (لو المالك فعّلها)

const ar=(v)=>D.n(v);
const OPEN={};   // (v9.529) حالة طيّ المجموعات خارج الـDOM
const IMG=new URL('../../img/me/',import.meta.url).href;   // (v9.531) أيقونات مجسّمة (PNG شفاف) — أي صورة تفشل تظهر مكانها الإيموجي
function agpeyaStats(S){
  const days=S&&S.days||{}, min=Math.max(1,Math.min(7,Number(S&&S.streakMin)||1));
  const today=D.key(), count=k=>(days[k]||[]).length;
  let k=count(today)>=min?today:D.addDays(today,-1), streak=0;
  while(streak<4000&&count(k)>=min){streak++;k=D.addDays(k,-1);}
  return {streak, today:count(today), week:Array.from({length:7},(_,i)=>count(D.addDays(today,-i))).reduce((a,b)=>a+b,0)};
}
function css(){ if(document.getElementById('me-css')) return; const l=document.createElement('link'); l.id='me-css'; l.rel='stylesheet'; l.href=new URL('../../css/me.css',import.meta.url).href; document.head.appendChild(l); }   // (v9.529)
export async function mount(el){
  css();
  const p=await A.activeProfile();
  if(!p){ el.innerHTML='<div class="ph">غير مسجّل.</div>'; return; }
  const [st,lb,last,ag,lit,attempts,session,bookData] = await Promise.all([
    db.get('settings').catch(()=>null),db.get('lastBackup').catch(()=>null),LIB.getLast().catch(()=>null),db.get('agpeya').catch(()=>null),db.get('liturgy').catch(()=>null),R.all().catch(()=>[]),EX.load().catch(()=>null),loadAll().catch(()=>null)
  ]);
  const hasPin=ACC.hasPin(p.id);
  const settings=st||{}, useImg=settings.meImg!==false;   // (v9.531) «عرض الأيقونات المجسّمة»
  const ic=(n,em,c)=>`<span class="mi${c?' '+c:''}" aria-hidden="true">${useImg?`<img src="${IMG}${n}.png" alt="" draggable="false" decoding="async">`:''}<i class="em">${em}</i></span>`;
  const notifOK=typeof Notification!=='undefined', perm=notifOK?Notification.permission:'unsupported';
  let idx=[]; try{idx=await LIB.index();}catch(e){}
  const lastBook=last&&idx.find(x=>x.id===last.id);
  const stats=agpeyaStats(ag||{});
  const books=bookData&&bookData.books||[];
  // (v9.502) الإنجازات: حساب محلي بالكامل من نتائج المخدوم + جدول المواعيد المخزّن. أي فشل = الكارت ما يظهرش والصفحة شغالة.
  let ach=null; try{ await AC.load(); ach=computeBadges({attempts,schedule:AC.schedule(),books,now:Date.now()}); }catch(e){ ach=null; }
  const sndLabel=()=>CE.soundOn()?'🔊 صوت الاحتفال: شغّال':'🔇 صوت الاحتفال: مقفول';
  const completed=new Set(attempts.map(a=>a.bookId+'|'+a.chapterNum));
  const doneCount=completed.size;
  const litEntries=lit&&lit.entries||{};
  const litCount=Object.keys(litEntries).length;
  const activeSession=!!session;
  const examName=activeSession?(books.find(b=>b.id===session.bid)?.title||session.bid)+' — إصحاح '+D.n(session.num):'';
  // (v9.529) حالة الطيّ خارج الـDOM (mount(el) بيتنادى تاني بعد الرقم السري/الإشعارات). undefined = الوضع الافتراضي.
  const since=await db.get('dataSince').catch(()=>null);
  const late=!!(since&&Date.now()-(lb||since)>14*864e5);   // نفس شرط js/reminders.js
  const isOpen=(k,def)=>OPEN[k]===undefined?def:OPEN[k];
  const grp=(k,def,title,sum,body)=>`<details class="me-grp g-${k}" id="g-${k}" data-g="${k}"${isOpen(k,def)?' open':''}><summary><span class="t">${title}</span>${sum||''}</summary><div class="bd">${body}</div></details>`;
  const initial=Array.from(String(p.name||'').trim())[0]||'👤';
  const lastLine=lb?'آخر نسخة: '+D.fmt(D.key(new Date(lb)),{day:'numeric',month:'long',year:'numeric'}):'لم تحفظ نسخة بعد';
  const goSub=activeSession?'اضغط لاستكمال الامتحان — '+esc(examName):lastBook?'كمّل القراءة — '+esc(lastBook.title)+' إصحاح '+ar(last.n):'افتح المكتبة';
  const unread=IB.countUnread(await IB.cached().catch(()=>({list:[]})));   // (v9.532) قراءة فقط
  const achBody=ach?`<div class="stats ach-st"><div class="st"><b>${ar(ach.stats.solved)}</b><small>إصحاح محلول</small></div><div class="st"><b>${ar(ach.stats.weekStreak)}</b><small>سلسلة الأسابيع</small></div></div>
      <div class="g-ab">${ach.badges.map((x,i)=>`<div class="bdg${x.unlocked?' on':''}">${ic(['trophy','star','book-journey'][i],x.icon,'ic')}<div class="tx"><b>${esc(x.name)}</b><small>${esc(x.desc)}</small></div><small>${x.unlocked?'✅':ar(x.progress)+'/'+ar(x.goal)}</small></div>`).join('')}</div>
      <button class="btn sec" id="snd" type="button">${sndLabel()}</button>
      <div class="hint">الصوت مقفول لحد ما تفتحه. لو موبايلك على الصامت ممكن ما تسمعش النغمة.</div>`:'';
  const avatar=p.gender==='بنت'?'avatar-girl':p.gender==='ولد'?'avatar-boy':'avatar-neutral';
  const bell=(n)=>n+(late?1:0);
  const bdg=`<i class="me-bdg"${bell(unread)?'':' hidden'}>${ar(bell(unread))}</i>`;
  el.innerHTML=`<div class="gate me${useImg?'':' me-noimg'}">
    <div class="me-top"><svg class="me-sky" viewBox="0 0 360 190" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs><radialGradient id="mg" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFE9A8" stop-opacity=".95"/><stop offset=".45" stop-color="#F2B563" stop-opacity=".35"/><stop offset="1" stop-color="#F2B563" stop-opacity="0"/></radialGradient></defs><g transform="translate(0,40)"><circle cx="262" cy="104" r="78" fill="url(#mg)"/><ellipse cx="70" cy="58" rx="44" ry="9" fill="#fff" opacity=".16"/><ellipse cx="96" cy="50" rx="30" ry="8" fill="#fff" opacity=".12"/><ellipse cx="300" cy="46" rx="38" ry="8" fill="#fff" opacity=".12"/></g><g fill="#FFE9A8" opacity=".8"><circle cx="40" cy="24" r="1.4"/><circle cx="118" cy="16" r="1.2"/><circle cx="196" cy="30" r="1.3"/><circle cx="330" cy="20" r="1.4"/></g><g transform="translate(0,40)"><path d="M0 128 Q60 108 120 122 T240 118 T360 124 V150 H0Z" fill="#12306b" opacity=".75"/><g fill="#0A1B42"><rect x="236" y="96" width="52" height="42"/><path d="M240 96 Q262 62 284 96Z"/><rect x="260.2" y="44" width="3.6" height="22"/><rect x="254" y="51" width="16" height="3.6"/><rect x="222" y="108" width="16" height="30"/><path d="M222 108 Q230 92 238 108Z"/><rect x="288" y="110" width="16" height="28"/><path d="M288 110 Q296 94 304 110Z"/><path d="M0 138 Q70 116 150 132 T360 134 V150 H0Z"/><path d="M34 138 L48 102 L62 138Z"/><path d="M52 138 L68 92 L84 138Z"/><path d="M314 138 L326 108 L338 138Z"/></g><path d="M256 138 V124 Q262 114 268 124 V138Z" fill="#F2D98C" opacity=".85"/></g></svg>
      ${useImg?`<img class="me-scene" src="${IMG}scene-header.webp" alt="" draggable="false" decoding="async">`:''}<i class="me-shade" aria-hidden="true"></i>
      <button type="button" class="me-hb hb-bell" data-open="remind" aria-label="التذكيرات والإشعارات">${ic('bell','🔔')}${bdg}</button>
      <button type="button" class="me-hb hb-gear" data-open="backup" aria-label="النسخة الاحتياطية">${ic('gear','⚙️')}</button>
      <button type="button" class="me-hb hb-ppl" data-open="data" aria-label="بياناتي وحساباتي">${ic('people','👥')}</button>
      <div class="me-tt"><h1>حسابي</h1><p>أهلًا بيك في خدمة إعدادي</p></div></div>
    <div class="me-hero me-card2">
      <div class="me-av-w">${useImg?`<img class="lr" src="${IMG}laurel.png" alt="" draggable="false">`:''}<div class="me-av" aria-hidden="true">${ic(avatar,esc(initial))}</div></div>
      <div class="me-nm"><h2>${ic('crown','👑','cr')} ${esc(p.name)}</h2><div class="hint">الصف: <b>${esc(p.grade)}</b></div></div>
      <div class="me-cnt">${ic('open-book','📖','si')}<b>${ar(doneCount)}</b><small>إصحاح</small></div>
      <button type="button" class="me-go" data-go="${activeSession?'books':'library'}"><b>✝ لنصلي في رحلة معرفة كلمة الله</b><small>${goSub}</small></button>
    </div>
    ${late?`<div class="me-alert" role="alert"><span>⚠️ ${lb?'مضى أكثر من ١٤ يوماً على آخر نسخة احتياطية.':'لم تحفظ نسخة احتياطية بعد.'}</span><button type="button" data-open="backup">احفظ نسخة</button></div>`:''}
    <details class="me-grp g-goals" id="g-goals" data-g="goals"${isOpen('goals',false)?' open':''}><summary><span class="t">🎯 أهدافي</span></summary><div class="bd" id="glBody"><p class="hint">قريباً — لسه خادمك ما فعّلهاش.</p></div></details>
    <details class="me-grp g-journey" id="g-journey" data-g="journey"${isOpen('journey',true)?' open':''}><summary>🧭 رحلتي</summary><div class="bd">
      <div class="me-card me-tre">${ic('chest','🎁','chest')}
        <div class="tx"><b>${ic('target','🗝️','ti')} رحلة الكنوز — قريباً</b><p>اكتشف المكافآت والمفاجآت في المرحلة الجاية.</p><div id="treasure"></div></div></div>
      <div id="t3box" class="t3" style="display:none"></div>
    </div></details>
    <div class="me-duo">
      <section class="me-box me-svcbox"><h3>${ic('church-green','⛪','ti')} أقسام الخدمة</h3><div class="me-svc">
        <button type="button" class="svc s-ag" data-go="agpeya">${ic('agpeya','🙏','ic')}<b>الأجبية</b><small>🔥 ${ar(stats.streak)} يوم</small><small>اليوم ${ar(stats.today)}/٧</small></button>
        <button type="button" class="svc s-li" data-go="liturgy">${ic('church','⛪','ic')}<b>القداسات</b><small>${ar(litCount)} سجل</small></button>
        <button type="button" class="svc s-cf" data-go="confession"><span class="ic">📅</span><b>الاعتراف</b><small>موعدك وسجلّك</small></button>
      </div></section>
      <section class="me-box" id="t3pg"><h3>${ic('chart','📊','ti')} تقدمي في الأسفار</h3><p class="hint">جارٍ تحميل التقدم…</p></section>
    </div>
    <div class="me-sec">خدماتي السريعة</div>
    <div class="me-qk">
      <button type="button" class="qk q-in" data-open="data">${ic('info','ℹ️','ic')}<b>معلوماتي الشخصية</b></button>
      <button type="button" class="qk q-us" data-open="data">${ic('user','👤','ic')}<b>تغيير الحساب أو إزالته</b></button>
      <button type="button" class="qk q-bl" data-open="remind">${ic('bell-green','🔔','ic')}<b>التنبيهات والإشعارات</b></button>
      <div id="cpslot" style="display:contents"><div class="qk q-gf" aria-disabled="true">${ic('gift','🎁','ic')}<b>مكافآت وهدايا</b><small>قريباً</small></div></div>
    </div>
    ${ach?`<div class="me-sec">إنجازاتي</div><div class="me-ach">${['organized','steady'].map(id=>ach.badges.find(x=>x.id===id)).filter(Boolean).map(x=>`<div class="ab ab-${x.id}${x.unlocked?' on':''}">${ic(x.id==='organized'?'star':'book-journey',x.icon,'ic')}<b>${esc(x.name)}</b><small>${x.unlocked?'✅ اتحقق':ar(x.progress)+'/'+ar(x.goal)}</small></div>`).join('')}<button type="button" class="ab ab-all" data-open="ach">${ic('trophy','🏆','ic')}<b>عرض جميع الإنجازات</b></button></div>`:''}
    ${ach?grp('ach',false,ic('trophy','🏆','ti')+' كل الإنجازات','',achBody):''}
    <details class="me-grp g-coupons" id="g-coupons" data-g="coupons"${isOpen('coupons',false)?' open':''} hidden><summary><span class="t">🎁 رصيد كوبوناتي</span></summary><div class="bd" id="cpbody"></div></details>
    ${grp('data',false,'👤 بياناتي وحساباتي','',`<div class="k">الاسم</div><div>${esc(p.name)}</div>
      <div class="k">الصف</div><div>${esc(p.grade)}</div><div class="k">كود الاسترجاع</div><div class="code" style="font-size:1.6rem">${esc(p.code)}</div>
      <div class="k" style="margin-top:14px">👥 الحسابات على هذا الجهاز</div>
      <p class="hint">${ar(ACC.count())} من ${ar(ACC.MAX)} حسابات. تبديل المخدوم لا يمسح أي بيانات. الرقم السري يُطلب فقط لما يكون على الجهاز أكتر من حساب.</p>
      <button class="btn" id="sw">🔁 تبديل المخدوم</button>
      <button class="btn sec" id="pinb">🔒 ${hasPin?'تغيير الرقم السري':'وضع رقم سري'}</button>${hasPin?'<button class="btn sec" id="pinx">إلغاء الرقم السري</button>':''}
      <div id="pinbox"></div>
      <button class="btn sec" id="rmv" style="color:var(--rust)">🗑️ إزالة هذا الحساب من الجهاز</button>
      <div class="hint" id="acm"></div>`)}
    ${grp('backup',late,'💾 النسخة الاحتياطية'+(late?' <span class="me-badge">متأخرة</span>':''),'<p class="warn me-wn">سجلات الأجبية والقداسات والاعتراف محفوظة على هذا الجهاز فقط. لو فقدته أو مُسحت بيانات التطبيق بدون نسخة احتياطية فستضيع. الملف يحتوي سجلاتك فاحتفظ به في مكان خاص.</p>',`<div class="hint">${lastLine}</div>
      <button class="btn" id="bx">حفظ ملف النسخة</button>
      ${B.canShareFiles()?'<button class="btn sec" id="bs">مشاركة الملف</button>':''}
      <button class="btn sec" id="bi">استيراد نسخة (دمج مع السجلات الحالية)</button>
      <input type="file" id="bf" accept="application/json,.json" hidden><div class="hint" id="bm"></div>`)}
    ${grp('remind',false,'🔔 التذكيرات والإشعارات<span class="me-badge" id="pushbadge" hidden>اشتراك غير مكتمل</span>','',`<label class="chk"><input type="checkbox" id="rm" ${settings.remind===false?'':'checked'}> تفعيل التذكيرات داخل التطبيق</label>
      <button class="btn sec" id="nt" ${perm==='granted'||perm==='denied'||!notifOK?'disabled':''}>${!notifOK?'الإشعارات غير مدعومة':perm==='granted'?'إشعارات الجهاز مفعّلة':perm==='denied'?'الإشعارات محجوبة من إعدادات المتصفح':'تفعيل إشعارات الجهاز'}</button>
      <div class="hint">الإشعار يظهر عند فتح التطبيق بنص عام ("تذكير من التطبيق")، وقد تحتاج بعض هواتف الأندرويد لاستثناء التطبيق من توفير البطارية.</div>
      <div id="pushbox" style="margin-top:14px"></div>`)}
    <div class="me-foot"><b>ℹ️ معلومات التطبيق</b>
      <label class="chk"><input type="checkbox" id="meimg" ${useImg?'checked':''}> عرض الأيقونات المجسّمة (أوقفها لتوفير الباقة)</label>
      <div class="hint" id="appver">رقم النسخة: ${esc(APP_VERSION)}</div>
      <div class="hint" id="lnkst">حالة الاتصال: جارٍ التحقق…</div></div></div>`;
  // (v9.531) صورة تفشل ← الإيموجي البديل (error لا يفور، فنلتقطه بالـcapture مرة واحدة لكل عنصر)
  if(!el._meErr){ el._meErr=true; el.addEventListener('error',(e)=>{ const t=e.target; if(!t||t.tagName!=='IMG') return; if(t.classList.contains('me-scene')||t.classList.contains('lr')) t.remove(); else if(t.parentNode&&t.parentNode.classList) t.parentNode.classList.add('x'); },true); }
  el.querySelectorAll('details.me-grp').forEach(d=>{ d.ontoggle=()=>{ OPEN[d.dataset.g]=d.open; }; });
  // (v9.497) حالة ربط الجهاز بالحساب: قراءة فقط. أي فشل = «تعذّر التحقق» والصفحة شغالة.
  SY.linkStatus().catch(()=>null).then(v=>{ const x=el.querySelector('#lnkst'); if(!x) return;
    x.textContent=v===true?'حالة الاتصال: ✅ الجهاز مربوط بحسابك':v===false?'حالة الاتصال: ⚠️ الجهاز مش مربوط بحسابك. كلّم خادمك وابعتله رقم النسخة.':'حالة الاتصال: تعذّر التحقق الآن (تأكد من النت)';
    if(v===false) x.className='warn'; }).catch(()=>{});
  { const sb=el.querySelector('#snd'); if(sb) sb.onclick=()=>{ CE.setSound(!CE.soundOn()); sb.textContent=sndLabel(); if(CE.soundOn()) CE.tone(); }; }
  const $=(s)=>el.querySelector(s), msg=(t)=>{ const m=$('#bm'); if(m) m.textContent=t; };
  if(el._meUn) removeEventListener('lawha:unread',el._meUn);
  el._meUn=(e)=>{ const b=el.querySelector('.me-bdg'); if(!b) return; const n=bell(Number(e.detail)||0); b.textContent=ar(n); b.hidden=!n; };
  addEventListener('lawha:unread',el._meUn);
  mountTop3($('#t3box'),{profile:p,books,attempts,pbox:$('#t3pg'),failed:!bookData||(!books.length&&!!(bookData.problems&&bookData.problems.length||attempts.length))}).catch(()=>{});   // (v9.523) في الخلفية؛ أي فشل يخفي الكروت بس
  mountCoupons({profile:p,slot:$('#cpslot'),group:$('#g-coupons'),body:$('#cpbody'),icon:ic('gift','🎁','ic')}).catch(()=>{});   // (v9.549) في الخلفية
  mountGoals({profile:p,slot:$('#glBody')}).catch(()=>{});   // (v9.564) في الخلفية؛ لو مش مفعّلة أو أوفلاين يفضل «قريباً» زي ما هو
  el.onclick=(e)=>{ const o=e.target.closest('[data-open]'); if(o){ const g=$('#g-'+o.dataset.open); if(g){ g.open=true; OPEN[o.dataset.open]=true; g.scrollIntoView({behavior:'smooth',block:'start'}); } return; } const t=e.target.closest('[data-go]'); if(t) location.hash='#/'+t.dataset.go; };   // (v9.529) data-open يفتح مجموعة بدون تغيير الـhash
  const doExport=(share)=>async()=>{ try{ await B.exportFile(share); msg('تم حفظ النسخة ✅'); }catch(e){ if(e&&e.name!=='AbortError') msg('تعذّر حفظ الملف'); } };
  $('#bx').onclick=doExport(false); const bs=$('#bs'); if(bs) bs.onclick=doExport(true);
  $('#bi').onclick=()=>$('#bf').click();
  $('#bf').onchange=async(e)=>{
    const f=e.target.files[0]; e.target.value=''; if(!f) return;
    try{
      const r=B.parseBackup(await f.text());
      if(r.owner&&r.owner.id&&r.owner.id!==p.id&&!confirm('هذه النسخة تخص «'+r.owner.name+'». هل تريد دمج سجلاتها مع حسابك الحالي؟')) return;
      const added=await B.applyBackup(r.clean); msg(`تم الاستيراد: ${D.n(added)} سجل جديد من ${D.n(r.count)}`);
    }catch(err){ msg(err.message||'تعذّر الاستيراد'); }
  };

  // (v9.45) إشعارات الإصحاحات حتى لو التطبيق مقفول (Web Push). في المرحلة ١: تفعيل الجهاز + إشعار تجريبي.
  const PM={denied:'الإذن اتحجب.',dismissed:'ما اتفعّلش (الإذن اتقفل).',subscribe:'تعذّر الاشتراك. جرّب تاني على نت أقوى.',offline:'مفيش اتصال بالنت.',nosql:'الخدمة لسه ما اتجهّزتش على السيرفر.',not_owner:'تعذّر ربط الحساب. حدّث التطبيق وجرّب تاني.',server:'تعذّر التنفيذ. جرّب بعد شوية.',unsupported:'الإشعارات غير مدعومة هنا.',
    rate:'استنى شوية وجرّب تاني.',nofn:'دالة الإرسال غير منشورة على السيرفر.',novapid:'مفاتيح الإرسال غير مضبوطة على السيرفر.',not_found:'الجهاز غير مسجّل. اضغط «إعادة التفعيل».',failed:'الإرسال فشل. جرّب تاني.',gone:'الاشتراك انتهى. فعّل تاني.'};
  async function paintPush(note){
    const b=$('#pushbox'); if(!b) return;
    const st=await PUSH.state(p.id).catch(()=>({s:'off'})), say=(t)=>note?`<div class="hint" id="pushm">${esc(note)}</div>`:'<div class="hint" id="pushm"></div>';
    { const pb=$('#pushbadge'); if(pb) pb.hidden=st.s!=='partial'; }   // (v9.529)
    if(st.s==='off'){ b.innerHTML=''; return; }
    const head='<b>🔔 إشعارات الإصحاحات</b>', intro='<div class="hint">تنبيه لما إصحاح يتفتح، حتى لو التطبيق مقفول. التنبيهات التلقائية بتبدأ في تحديث قريب، ودلوقتي تقدر تفعّل جهازك وتجرّب إشعار تجريبي.</div>';
    const bat='<div class="hint">لو الإشعار اتأخر: من إعدادات الأندرويد اسمح لـChrome بالعمل في الخلفية بدون توفير بطارية.</div>';
    if(st.s==='unsupported') b.innerHTML=head+'<div class="hint">المتصفح ده ما بيدعمش الإشعارات والتطبيق مقفول. على آيفون: ثبّت التطبيق على الشاشة الرئيسية الأول (مشاركة ← إضافة إلى الشاشة الرئيسية).</div>';
    else if(st.s==='denied') b.innerHTML=head+'<div class="hint">الإشعارات محجوبة. افتح إعدادات الموقع/التطبيق في الموبايل واسمح بالإشعارات، وبعدين ارجع هنا.</div>';
    else if(st.s==='idle') b.innerHTML=head+intro+'<button class="btn" id="pe">🔔 فعّل إشعارات الإصحاحات</button>'+say()+bat;
    else if(st.s==='partial') b.innerHTML=head+'<div class="warn">اشتراك الجهاز غير مكتمل.</div><button class="btn" id="pe">إعادة التفعيل</button>'+say();
    else b.innerHTML=head+'<div class="hint">✅ مفعّلة على هذا الجهاز'+(st.unsure?' (لم يتم التحقق من السيرفر، لا يوجد اتصال)':'')+'.</div><button class="btn sec" id="pt">إرسال إشعار تجريبي</button><button class="btn sec" id="px">إيقاف</button>'+say()+bat;
    const m=(t)=>{ const x=$('#pushm'); if(x) x.textContent=t; }, lock=(x,on)=>{ if(x){ x.disabled=on; } };
    const pe=$('#pe'), pt=$('#pt'), px=$('#px');
    if(pe) pe.onclick=async()=>{ lock(pe,true); const r=await PUSH.enable(p.id); if(r.ok) return paintPush('اتفعّلت ✅ جرّب «إرسال إشعار تجريبي».'); lock(pe,false); m(PM[r.reason]||PM.server); };
    if(pt) pt.onclick=async()=>{ lock(pt,true); m('جارٍ الإرسال…'); const r=await PUSH.test(); lock(pt,false); m(r.ok?'اتبعت إشعار تجريبي ✅ لو ما ظهرش خلال ثواني راجع إعدادات إشعارات Chrome وتوفير البطارية.':(PM[r.reason]||PM.server)); };
    if(px) px.onclick=async()=>{ lock(px,true); const r=await PUSH.disable(p.id); if(r.ok) return paintPush('اتوقفت الإشعارات على هذا الحساب.'); lock(px,false); m(PM[r.reason]||PM.server); };
  }
  paintPush();
  $('#meimg').onchange=async(e)=>{ const s=(await db.get('settings'))||{}; s.meImg=e.target.checked; await db.set('settings',s); mount(el); };   // (v9.531)
  $('#rm').onchange=async(e)=>{ const s=(await db.get('settings'))||{}; s.remind=e.target.checked; await db.set('settings',s); dispatchEvent(new Event('lawha:data')); };
  $('#nt').onclick=async()=>{
    const r=await Notification.requestPermission();
    if(r==='granted'){ try{ await (await navigator.serviceWorker.ready).showNotification('تذكير من التطبيق',{body:'تم تفعيل الإشعارات',icon:new URL('../../icons/icon-192.png',import.meta.url).href}); }catch(e){} }
    mount(el);
  };
  const am=(t)=>{ const m=$('#acm'); if(m) m.textContent=t; };
  $('#sw').onclick=()=>{ A.logout(); location.reload(); };
  $('#pinb').onclick=()=>{
    if(!ACC.pinSupported()){ am('المتصفح ده لا يدعم حفظ الرقم السري.'); return; }
    const IN='type="password" inputmode="numeric" maxlength="4" dir="ltr" autocomplete="off" style="text-align:center;letter-spacing:8px"';
    $('#pinbox').innerHTML=`${hasPin?`<div class="fld"><label>الرقم الحالي</label><input id="pc" ${IN}></div>`:''}
      <div class="fld"><label>الرقم الجديد (٤ أرقام)</label><input id="p1" ${IN}></div>
      <div class="fld"><label>أعد كتابته</label><input id="p2" ${IN}></div><button class="btn" id="ps">حفظ</button>`;
    $('#ps').onclick=async()=>{
      if(hasPin){ const r=await ACC.verifyPin(p.id,$('#pc').value); if(!r.ok){ am(r.locked?'محاولات كتير غلط. استنى ٥ دقايق.':'الرقم الحالي غلط.'); return; } }
      const a=ACC.validPin($('#p1').value), b=ACC.validPin($('#p2').value);
      if(!a){ am('الرقم لازم يكون ٤ أرقام.'); return; }
      if(a!==b){ am('الرقمان غير متطابقين.'); return; }
      if(await ACC.setPin(p.id,a)) mount(el); else am('تعذّر حفظ الرقم.');
    };
  };
  const px=$('#pinx'); if(px) px.onclick=async()=>{
    const v=prompt('اكتب الرقم السري الحالي لإلغائه'); if(v==null) return;
    const r=await ACC.verifyPin(p.id,v); if(!r.ok){ am(r.locked?'محاولات كتير غلط. استنى ٥ دقايق.':'الرقم غلط.'); return; }
    await ACC.clearPin(p.id); mount(el);
  };
  $('#rmv').onclick=async()=>{
    if(!confirm('هتتشال «'+p.name+'» من الجهاز مع سجلات الأجبية والقداسات والاعتراف والرسائل. تأكد إنك حافظ كود الاسترجاع ('+p.code+') ونسخة احتياطية. متأكد؟')) return;
    if(ACC.hasPin(p.id)){ const v=prompt('اكتب الرقم السري للتأكيد'); if(v==null) return; const r=await ACC.verifyPin(p.id,v); if(!r.ok){ am(r.locked?'محاولات كتير غلط. استنى ٥ دقايق.':'الرقم غلط.'); return; } }
    am('جارٍ رفع البيانات المعلّقة…'); try{ await SY.flush(); }catch(e){}
    let r=await ACC.remove(p.id);
    if(!r.ok&&r.reason==='dead'){   // (v9.498) نتايج فشلت نهائياً (مش بتحاول تاني): نسمح بالحذف بعد تحذير صريح
      if(!confirm('⚠️ لو مسحت الحساب:\n• فيه '+ar(r.n)+' نتيجة لسه ما اتبعتتش (فشلت نهائياً) هتضيع نهائياً.\n• نتايجك اللي اتبعتت هتفضل على السيرفر.\n• لو عايز ترجع، محتاج كودك (أو كود جديد من الخادم).\nمتأكد؟')) return;
      r=await ACC.remove(p.id,{force:true});
    }
    if(!r.ok){ am('في '+ar(r.n)+' بيانات لسه ما اترفعتش للسيرفر. اتصل بالنت وجرّب تاني.'); return; }
    location.reload();
  };
}
