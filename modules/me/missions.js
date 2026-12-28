// (v9.566) «مهامي» — مرحلة 2أ: إعدادات ووصف فقط. لا تقدم ولا صرف كوبونات (2ب).
import {SUPABASE_URL as BASE, SUPABASE_ANON_KEY as KEY} from '../../js/config.js';
import {esc} from '../../js/consts.js';
import * as SY from '../../js/sync.js';   // (v9.567)

export const KEYS=['chapters','score','book','tasmee'];
export const META={
  chapters:{icon:'📖',title:'قراءة إصحاحات متتالية',base:3},
  score:{icon:'💯',title:'الدرجة الكاملة',base:1},
  book:{icon:'🏁',title:'إنهاء سفر',base:1},
  tasmee:{icon:'🗣️',title:'تسميع آيات سفر',base:1},
  treasure:{icon:'🏆',title:'رحلة الكنوز',base:1}};   // (v9.575) مش في KEYS — نظام مستقل (goal_treasures)، مش مهمة أسبوعية

export const cairoDate=(ms)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms));
const addDays=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*864e5).toISOString().slice(0,10);
export const weekStart=(d)=>addDays(d,-new Date(d+'T00:00:00Z').getUTCDay());   // الأحد
export const nextSunday=(d)=>addDays(weekStart(d),7);
export const target=(v)=>(Number(v.base)||1)*(Number(v.mult)||1);
export function versionFor(list,day){
  let hit=null; for(const v of Array.isArray(list)?list:[]) if(v&&v.from<=day&&(!hit||v.from>=hit.from)) hit=v; return hit;
}
export function visibleMissions(data,today=(data&&data.today)||cairoDate(Date.now())){
  const out=[];
  if(!data) return out;
  // (v9.570) تُلحق بنفس المصفوفة (goals.js بيمررها زي ما هي لـmissionsHtml)
  out.awards=data.awards||[]; out.today=today; out.badClock=!!data.today&&cairoDate(Date.now())!==data.today;
  if(data.stop_all) return out;
  for(const key of KEYS){
    const list=data.missions&&data.missions[key];
    const cur=versionFor(list,weekStart(today));
    if(cur&&cur.active){ out.push({...cur,key,starts:null,
      ...(key==='chapters'?{done:data.done}:key==='score'?{done:data.doneScore}:key==='book'?{done:data.doneBooks}:{})}); continue; }   // (v9.569) score/book
    const nx=versionFor(list,nextSunday(today));
    if(nx&&nx.active) out.push({...nx,key,starts:nx.from});
  }
  return out;
}
const many=(n,one,two,few,lot)=>n===1?one:n===2?two:n<=10?n+' '+few:n+' '+lot;
export function describe(m){
  const n=target(m);
  if(m.key==='chapters') return n===1?'اقرا إصحاح واحد':'اقرا '+many(n,'','إصحاحين','إصحاحات','إصحاح')+' ورا بعض من نفس السفر';
  if(m.key==='score') return 'خد الدرجة الكاملة في '+many(n,'امتحان واحد','امتحانين','امتحانات','امتحان');
  if(m.key==='book') return 'خلّص '+many(n,'سفر كامل','سفرين كاملين','أسفار كاملة','سفر كامل');
  return 'سمّع آيات '+many(n,'سفر','سفرين','أسفار','سفر')+(m.note?' — '+m.note:'');
}
export const periodText=(m)=>m.key==='book'?'مرة لكل سفر':m.period==='once'?'مرة واحدة':'كل أسبوع (الأحد – السبت)';
const dm=(d)=>d.slice(8)+'/'+d.slice(5,7);

// (v9.567) أطول تتالي في نفس السفر لأول محاولات الأسبوع الحالي
export function bestRun(rows,today){
  const w=weekStart(today), books={};
  for(const r of rows||[]) if(weekStart(cairoDate(Date.parse(r.attempted_at)))===w) (books[r.book_id]=books[r.book_id]||new Set()).add(r.chapter_num);
  let best=0;
  for(const s of Object.values(books)) for(const c of s) if(!s.has(c-1)){ let n=1; while(s.has(c+n)) n++; if(n>best) best=n; }
  return best;
}
// (v9.569) عدد امتحانات الدرجة الكاملة (أول محاولة) في الأسبوع الحالي — نفس صفوف bestRun بالظبط (score/total مضافين للـselect)
export function scoreCount(rows,today){
  const w=weekStart(today); let n=0;
  for(const r of rows||[]) if(weekStart(cairoDate(Date.parse(r.attempted_at)))===w && Number(r.score)===Number(r.total)) n++;
  return n;
}
// (v9.569) عدد الأسفار المكتملة تراكميًا (كل العمر، مش بس الأسبوع) — counts = نتيجة book_chapter_counts() {book_id:عدد}
export function bookProgress(rows,counts){
  const sets={};
  for(const r of rows||[]) (sets[r.book_id]=sets[r.book_id]||new Set()).add(r.chapter_num);
  let n=0;
  for(const id of Object.keys(sets)){ const tot=counts&&counts[id]; if(tot&&sets[id].size>=tot) n++; }
  return n;
}
// (v9.570) تواريخ الاعتماد بتوقيت القاهرة
export function stamp(ts){
  const t=Date.parse(ts); if(!Number.isFinite(t)) return '';
  const p={}; for(const x of new Intl.DateTimeFormat('en-US',{timeZone:'Africa/Cairo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hour12:true}).formatToParts(new Date(t))) p[x.type]=x.value;
  return `${p.day}/${p.month} · ${p.hour}:${p.minute} ${p.dayPeriod==='PM'?'م':'ص'}`;
}
const eventAt=(a)=>a.status==='voided'?a.voided_at:a.approved_at;
export function awardText(a){
  const d=stamp(eventAt(a)).split(' · ')[0];
  return a.status==='voided'?'↩ ملغاة'+(d?' · '+d:''):'✅ تمت الموافقة'+(d?' · '+d:'')+` · ${Number(a.coupons)||0} 🪙`;
}
// اعتماد الفترة الحالية للكارت (chapters/score/tasmee). «إنهاء سفر» لكل سفر لوحده ← بيظهر في «آخر الموافقات».
export function awardFor(m,awards,today){
  if(m.starts||m.key==='book'||!today) return null;
  const per=m.key==='tasmee'&&m.period==='once'?'once':weekStart(today);
  return (awards||[]).find(a=>a.mission===m.key&&a.period===per)||null;
}
export function recentAwards(list,days=14){
  const today=list.today; if(!today) return [];
  const since=addDays(today,-days), shown=new Set(list.map(m=>awardFor(m,list.awards,today)).filter(Boolean));
  return (list.awards||[]).filter(a=>{ const t=Date.parse(eventAt(a)); return !shown.has(a)&&Number.isFinite(t)&&cairoDate(t)>=since; })
    .sort((a,b)=>Date.parse(eventAt(b))-Date.parse(eventAt(a)));
}
function progressHtml(m,award){
  if(m.starts) return '';
  const got=award?`<small>${awardText(award)}</small>`:'';
  if(m.key==='tasmee'&&got) return got;
  if(m.key==='tasmee') return '<small>⏳ في انتظار تعليم المسؤول</small>';
  if(m.key!=='chapters'&&m.key!=='score'&&m.key!=='book') return '';
  if(m.done==null) return got||'<small>تعذّر تحديث تقدمك — افتح النت وجرّب تاني</small>';
  const n=target(m), d=Math.min(m.done,n);
  const label=m.key==='chapters'?`📖 ${d} من ${n} هذا الأسبوع`:m.key==='score'?`📖 ${d} من ${n} امتحان كامل هذا الأسبوع`:`🏁 ${d} من ${n} أسفار مكتملة`;
  const doneMsg=m.key==='book'?'✅ وصلت للهدف! الصرف باعتماد المسؤول لكل سفر خلصته':'✅ كملت! الكوبونات تنزل بعد مراجعة المسؤول';
  return `<small>${label}</small><span style="display:block;height:6px;background:#1E293B;border-radius:6px"><span style="display:block;height:6px;width:${Math.round(d*100/n)}%;background:#22C55E;border-radius:6px"></span></span>${got||(d>=n?`<small>${doneMsg}</small>`:'')}`;
}

export function missionsHtml(list){
  const recent=recentAwards(list);
  if(!list.length&&!recent.length&&!list.badClock) return '';
  const what=(x)=>x.mission==='book'?`سفر «${esc(x.book_title||x.period)}»`:x.mission==='treasure'?`كنز «${esc(x.treasure_title||x.period)}»`:x.period==='once'?META[x.mission].title:`${META[x.mission].title} · أسبوع ${dm(x.period)}`;   // (v9.575) + treasure
  return `<div class="gl-ms"><h4>🎯 مهامي</h4>${list.badClock?'<small class="gl-note">⚠️ تاريخ الموبايل مش مظبوط — اضبط ساعة الجهاز.</small>':''}${list.map(m=>`<div class="gl-m"><span class="gl-ic">${META[m.key].icon}</span><span class="gl-tx"><b>${esc(describe(m))}</b><small>${esc(periodText(m))} · 🪙 ${Number(m.coupons)||0} كوبون</small>${m.starts?`<small>تبدأ الأحد ${dm(m.starts)}</small>`:''}${progressHtml(m,awardFor(m,list.awards,list.today))}</span></div>`).join('')}${list.some(m=>m.key==='tasmee'&&!m.starts)?'<small class="gl-note">مهمة التسميع بيعلّمها المسؤول بعد ما يسمّعلك.</small>':''}${recent.length?`<h4>آخر الموافقات</h4>${recent.map(x=>`<div class="gl-m"><span class="gl-ic">${META[x.mission].icon}</span><span class="gl-tx"><b>${what(x)}</b><small>${awardText(x)}</small></span></div>`).join('')}`:''}</div>`;
}

export async function fetchMissions(pid){
  if(!BASE||!KEY) return null;
  const c=new AbortController(), t=setTimeout(()=>c.abort(),6000);
  try{
    const r=await fetch(BASE+'/rest/v1/rpc/get_goal_missions',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json'},body:'{}',signal:c.signal});
    const data=r.ok?await r.json():null;
    if(data&&pid) await fetchProgress(data,pid,c.signal);   // (v9.569) chapters+score+book بنفس الاستعلام
    return data;
  }catch(e){ return null; }
  finally{ clearTimeout(t); }
}

// (v9.569) بدل fetchDone وحدها: نفس الاستعلام (بدون حد تاريخ — مهمة «إنهاء سفر» تراكمية على كل العمر) يغذّي الثلاثة.
// استعلام إضافي خفيف (book_chapter_counts) بس لو مهمة «إنهاء سفر» معرّفة أصلًا. فشل أي جزء يسيب قيمته null (رسالة «تعذّر» في عرضه فقط، من غير ما يوقف الباقي).
async function fetchProgress(data,pid,signal){
  let rows=null;
  try{
    const tk=await SY.studentToken();
    if(tk){
      const r=await fetch(`${BASE}/rest/v1/results?profile_id=eq.${encodeURIComponent(pid)}&attempt_no=eq.1&select=book_id,chapter_num,score,total,attempted_at&limit=3000`,{headers:{apikey:KEY,Authorization:'Bearer '+tk},signal,cache:'no-store'});
      if(r.ok) rows=await r.json();
      // (v9.570) اعتماداتي؛ أي فشل (أو SQL لسه ما اتشغلش) يسيبها فاضية
      try{
        const g=await fetch(BASE+'/rest/v1/rpc/get_my_goal_awards',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+tk,'Content-Type':'application/json'},body:JSON.stringify({p_profile:pid}),signal,cache:'no-store'});
        if(g.ok) data.awards=await g.json();
      }catch(e){}
    }
  }catch(e){}
  data.done=rows?bestRun(rows,data.today):null;
  data.doneScore=rows?scoreCount(rows,data.today):null;
  if(data.missions&&data.missions.book&&data.missions.book.length){
    try{
      const cr=await fetch(BASE+'/rest/v1/rpc/book_chapter_counts',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json'},body:'{}',signal});
      data.doneBooks=(rows&&cr.ok)?bookProgress(rows,await cr.json()):null;
    }catch(e){ data.doneBooks=null; }
  }
}

// ===== (v9.567) اعتماد المالك ===== (v9.569: مدعّمة بـ mission لثلاثة أنواع — chapters/score/book؛ تسميع في tasmeeHtml تحت)
export const bulkItems=(p)=>(p||[]).filter(x=>!x.suspect);
// (v9.570) سبب علم التوقيت
const span=(min)=>min<60?min+' دقيقة':min<2880?Math.round(min/60)+' ساعة':Math.round(min/1440)+' يوم';
export function skewText(s){
  const out=[];
  if(s&&s.ahead) out.push('ساعة الجهاز مقدّمة ~'+span(s.ahead));
  if(s&&s.late) out.push('اترفعت بعد الحل بـ'+span(s.late)+' (أوفلاين أو ساعة متأخرة)');
  return out.join(' · ')||'توقيت غير مطابق';
}
// (v9.572) تبويبات «اعتماد المهمات»: فلترة محلية من نفس owner_goal_pending
export const GA_TABS=[['all','الكل'],['chapters','📖 الإصحاحات'],['score','💯 الكاملة'],['book','🏁 إنهاء سفر'],['tasmee','🗣️ تسميع'],['treasure','🏆 الكنوز']];   // (v9.575)
export const filterPending=(p,tab)=>(p||[]).filter(x=>tab==='all'||x.mission===tab);
function gaBar(pending,tab){
  return `<div class="tabs2" style="overflow-x:auto">${GA_TABS.map(([k,l])=>{ const n=k==='tasmee'?0:filterPending(pending,k).length;
    return `<button type="button" data-a="gaTab" data-g="${k}" class="${k===tab?'on':''}" aria-pressed="${k===tab}" style="flex:0 0 auto;white-space:nowrap;font-size:.8rem;padding:9px 10px">${l}${n?` <span style="display:inline-block;min-width:18px;border-radius:9px;background:var(--bg-3);font-size:.7rem">${n}</span>`:''}</button>`; }).join('')}</div>`;
}
export function awardsHtml(pending,history,SB,tab='all',tasmee=''){
  const tz=tab==='all'?tasmee:tab==='tasmee'?(tasmee||'<div class="card2"><p class="hint">مهمة التسميع مش مفعّلة دلوقتي.</p></div>'):'';
  if(!pending) return gaBar([],tab)+(tab==='tasmee'?'':'<div class="card2"><b>✅ اعتماد المهمات</b><p class="hint">شغّل supabase/goal_awards.sql الأول، أو تأكد من النت.</p></div>')+tz;
  const shown=filterPending(pending,tab), bulk=bulkItems(shown), total=bulk.reduce((s,x)=>s+x.coupons,0);
  const row=(t,btns)=>`<div style="border-top:1px solid var(--bg-3);padding:8px 0">${t}<div style="display:flex;gap:6px;margin-top:4px">${btns}</div></div>`;
  const btn=(a,label,data)=>`<button class="btn" style="${SB}" data-a="${a}" ${data}>${label}</button>`;
  const names={approved:'✅ معتمد',rejected:'✖ مرفوض',voided:'↩ ملغي'};
  const line=(x)=>x.mission==='book'?`سفر «${esc(x.book_title||x.period)}» مكتمل · ${x.chapters} إصحاح`
    :x.mission==='treasure'?`كنز «${esc(x.title||x.period)}» · ${x.chapters} إصحاح (المطلوب ${x.need})`
    :x.mission==='score'?`أسبوع ${dm(x.period)} · ${x.chapters} امتحان كامل (المطلوب ${x.need})`
    :`أسبوع ${dm(x.period)} · ${x.chapters} إصحاحات (المطلوب ${x.need})`;
  const flags=(x)=>`${x.suspect&&x.skew?`<br><small>⚠️ ${skewText(x.skew)} — راجع قبل الاعتماد</small>`:''}${x.accounts>1?'<br><small>⚠️ الاسم على أكتر من حساب</small>':''}${x.had_stop?'<br><small>ℹ️ الأسبوع ده كان فيه إيقاف</small>':''}`;   // (v9.575) x.skew مش موجود للكنوز — &&x.skew بيمنع سطر فاضي
  const dd=(x,period)=>`data-k="${esc(x.student_key)}" data-mission="${x.mission}" data-period="${esc(period??x.period)}"`;
  const card=tab==='tasmee'?'':`<div class="card2"><b>✅ اعتماد المهمات (${shown.length})</b>
    ${bulk.length?btn('gaAll',`اعتماد الكل: ${bulk.length} · ${total} كوبون`,''):''}
    ${shown.map(x=>row(`<b>${esc(x.student_name)}</b> · ${esc(x.grade||'')} · ${META[x.mission].icon}<br><small>${line(x)} · ${x.coupons} 🪙</small>${flags(x)}`,
      btn('gaOne','اعتماد',dd(x))+btn('gaNo','رفض',dd(x)))).join('')||`<p class="hint">${tab==='all'?'مفيش حاجة مستنية.':'مفيش حاجة مستنية في «'+GA_TABS.find(t=>t[0]===tab)[1]+'».'}</p>`}</div>`;
  const log=`<div class="card2"><details><summary>السجل (${(history||[]).length})</summary>${(history||[]).map(h=>row(`${esc(h.student_name)} · ${h.mission==='book'?'سفر «'+esc(h.book_title||h.week)+'»':h.mission==='treasure'?'كنز «'+esc(h.treasure_title||h.week)+'»':h.week==='once'?'مرة واحدة':'أسبوع '+dm(h.week)} · ${h.coupons} 🪙 · ${names[h.status]}${h.approved_at?`<br><small>اعتُمد ${stamp(h.approved_at)}</small>`:''}${h.status==='voided'&&h.voided_at?`<br><small>اتلغى ${stamp(h.voided_at)}</small>`:''}`,
      h.status==='approved'?btn('gaVoid','إلغاء',`data-id="${h.id}"`):btn('gaOne','اعتماد تاني',dd(h,h.week)))).join('')}</details></div>`;
  return gaBar(pending,tab)+card+tz+log;
}

// (v9.569) تسميع — تعليم يدوي مباشر (بدون pending/approve). profiles: [{id,name,grade}]
export function tasmeeHtml(cfg,profiles,SB){
  const v=cfg&&cfg.missions?latest(cfg,'tasmee'):{active:false};
  if(!v.active) return '';
  const row=(p)=>`<div class="row" data-name="${esc(p.name)}" style="display:flex;justify-content:space-between;align-items:center;gap:8px;border-top:1px solid var(--bg-3);padding:6px 0">
    <span>${esc(p.name)} <small>${esc(p.grade||'')}</small></span>
    <button class="btn" style="${SB}" data-a="gtGrant" data-pid="${p.id}" data-name="${esc(p.name)}">✅ علّم التسميع</button></div>`;
  return `<div class="card2"><b>🗣️ تسميع — تعليم يدوي</b>
    <p class="hint">${esc(v.note||'(مفيش وصف محدد)')} · ${v.period==='once'?'مرة واحدة':'أسبوعي'} · 🪙 ${v.coupons} كوبون لكل مخدوم. اختار المخدوم اللي سمّع واضغط الزرار — الكوبونات بتصرف فورًا.</p>
    <input id="gtFilter" placeholder="دور بالاسم..." style="width:100%;margin-bottom:6px">
    <div id="gtList">${(profiles||[]).map(row).join('')||'<p class="hint">مفيش مخدومين.</p>'}</div></div>`;
}

// ===== لوحة المالك =====
const latest=(cfg,k)=>{ const l=(cfg&&cfg.missions&&cfg.missions[k])||[]; return l[l.length-1]||{active:false,base:META[k].base,mult:null,coupons:0,period:'week',note:''}; };
export function ownerHtml(cfg,SB){
  if(!cfg) return '<div class="card2"><b>🎯 المهمات</b><p class="hint">شغّل supabase/goal_missions.sql الأول، أو تأكد من النت.</p></div>';
  const num=(cls,label,v,min)=>`<div class="fld"><label>${label}</label><input class="${cls}" type="number" min="${min}" step="1" dir="ltr" value="${v??''}"></div>`;
  return `<div class="card2"><b>🎯 أهدافي — المهمات</b>
    <p class="hint">أي تعديل يسري من الأحد ${dm(nextSunday(cfg.today))}. «إيقاف الكل» يخفي فورًا. الصرف باعتمادك من «اعتماد المهمات» (قراءة/درجة كاملة/إنهاء سفر) — ما عدا «تسميع» فلها قسم تعليم يدوي منفصل هناك.</p>
    <label><input id="msStop" type="checkbox" ${cfg.stop_all?'checked':''}> ⛔ إيقاف كل المهمات</label>
    ${KEYS.map(k=>{ const v=latest(cfg,k); return `<div class="ms-row" data-k="${k}" style="border-top:1px solid var(--bg-3);padding-top:8px;margin-top:8px">
      <label><input class="msa" type="checkbox" ${v.active?'checked':''}> ${META[k].icon} ${META[k].title}</label>
      ${num('msb','الأساسي',v.base,1)}${num('msm','المضاعف (فاضي = 1)',v.mult,1)}${num('msc','الكوبونات',v.coupons,0)}
      ${k==='tasmee'?`<div class="fld"><label>أي آيات؟</label><input class="msn" maxlength="200" value="${esc(v.note||'')}"></div>
      <div class="fld"><label>الفترة</label><select class="msp"><option value="week">كل أسبوع</option><option value="once" ${v.period==='once'?'selected':''}>مرة واحدة</option></select></div>`:''}</div>`; }).join('')}
    <button class="btn" style="${SB}" data-a="msSave">حفظ المهمات</button></div>`;
}
export function readOwner(root){
  const missions={};
  for(const row of root.querySelectorAll('.ms-row')){
    const q=(s)=>row.querySelector(s), int=(s)=>{ const x=q(s).value.trim(); return x===''?null:Number(x); };
    missions[row.dataset.k]={active:q('.msa').checked,base:int('.msb'),mult:int('.msm'),coupons:int('.msc')??0,note:q('.msn')?q('.msn').value.trim():'',period:q('.msp')?q('.msp').value:'week'};
  }
  return {stop_all:root.querySelector('#msStop').checked,missions};
}
// رسالة خطأ (أو '') + تنبيه التأكيد (أو '')
export function checkSave(prev,next){
  for(const k of KEYS){
    const v=next.missions[k]; if(!v) continue;
    const ok=(x,a,b)=>Number.isInteger(x)&&x>=a&&x<=b;
    if(!ok(v.base,1,100)||(v.mult!=null&&!ok(v.mult,1,20))||!ok(v.coupons,0,100000)||(v.active&&v.coupons<1)) return {error:'راجع أرقام مهمة «'+META[k].title+'» (المهمة الشغّالة محتاجة كوبون واحد على الأقل).',warn:''};
  }
  const turnedOn=KEYS.some(k=>next.missions[k]&&next.missions[k].active&&(!latest(prev,k).active||(prev&&prev.stop_all)))&&!next.stop_all;
  let warn=turnedOn?'هتظهر للمخدومين. التقدم والاعتماد للقراءة المتتالية بس حاليًا؛ الباقي وصف.':'';
  const c=next.missions.chapters;
  if(c&&c.active&&target(c)>7) warn+=(warn?'\n':'')+'انتبه: أكتر من 7 إصحاحات، وبينزل 7 بس في الأسبوع.';
  return {error:'',warn};
}
