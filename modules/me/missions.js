// (v9.566) «مهامي» — مرحلة 2أ: إعدادات ووصف فقط. لا تقدم ولا صرف كوبونات (2ب).
import {SUPABASE_URL as BASE, SUPABASE_ANON_KEY as KEY} from '../../js/config.js';
import {esc} from '../../js/consts.js';
import * as SY from '../../js/sync.js';   // (v9.567)

export const KEYS=['chapters','score','book','tasmee'];
export const META={
  chapters:{icon:'📖',title:'قراءة إصحاحات متتالية',base:3},
  score:{icon:'💯',title:'الدرجة الكاملة',base:1},
  book:{icon:'🏁',title:'إنهاء سفر',base:1},
  tasmee:{icon:'🗣️',title:'تسميع آيات سفر',base:1}};

export const cairoDate=(ms)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms));
const addDays=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*864e5).toISOString().slice(0,10);
export const weekStart=(d)=>addDays(d,-new Date(d+'T00:00:00Z').getUTCDay());   // الأحد
export const nextSunday=(d)=>addDays(weekStart(d),7);
export const target=(v)=>(Number(v.base)||1)*(Number(v.mult)||1);
export function versionFor(list,day){
  let hit=null; for(const v of Array.isArray(list)?list:[]) if(v&&v.from<=day&&(!hit||v.from>=hit.from)) hit=v; return hit;
}
export function visibleMissions(data,today=(data&&data.today)||cairoDate(Date.now())){
  if(!data||data.stop_all) return [];
  const out=[];
  for(const key of KEYS){
    const list=data.missions&&data.missions[key];
    const cur=versionFor(list,weekStart(today));
    if(cur&&cur.active){ out.push({...cur,key,starts:null,...(key==='chapters'?{done:data.done}:{})}); continue; }
    const nx=versionFor(list,nextSunday(today));
    if(nx&&nx.active) out.push({...nx,key,starts:nx.from});
  }
  return out;
}
const many=(n,one,two,few,lot)=>n===1?one:n===2?two:n<=10?n+' '+few:n+' '+lot;
export function describe(m){
  const n=target(m);
  if(m.key==='chapters') return n===1?'اقرا إصحاح واحد':'اقرا '+many(n,'','إصحاحين','إصحاحات','إصحاح')+' ورا بعض من نفس السفر';
  if(m.key==='score') return 'خد الدرجة الكاملة 10/10 في '+many(n,'امتحان واحد','امتحانين','امتحانات','امتحان');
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
function progressHtml(m){
  if(m.key!=='chapters'||m.starts) return '';
  if(m.done==null) return '<small>تعذّر تحديث تقدمك — افتح النت وجرّب تاني</small>';
  const n=target(m), d=Math.min(m.done,n);
  return `<small>📖 ${d} من ${n} هذا الأسبوع</small><span style="display:block;height:6px;background:#1E293B;border-radius:6px"><span style="display:block;height:6px;width:${Math.round(d*100/n)}%;background:#22C55E;border-radius:6px"></span></span>${d>=n?'<small>✅ كملت! الكوبونات تنزل بعد مراجعة المسؤول</small>':''}`;
}

export function missionsHtml(list){
  if(!list.length) return '';
  return `<div class="gl-ms"><h4>🎯 مهامي</h4>${list.map(m=>`<div class="gl-m"><span class="gl-ic">${META[m.key].icon}</span><span class="gl-tx"><b>${esc(describe(m))}</b><small>${esc(periodText(m))} · 🪙 ${Number(m.coupons)||0} كوبون</small>${m.starts?`<small>تبدأ الأحد ${dm(m.starts)}</small>`:''}${progressHtml(m)}</span></div>`).join('')}${list.some(m=>m.key!=='chapters')?'<small class="gl-note">متابعة باقي المهمات قريباً.</small>':''}</div>`;
}

export async function fetchMissions(pid){
  if(!BASE||!KEY) return null;
  const c=new AbortController(), t=setTimeout(()=>c.abort(),6000);
  try{
    const r=await fetch(BASE+'/rest/v1/rpc/get_goal_missions',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json'},body:'{}',signal:c.signal});
    const data=r.ok?await r.json():null;
    if(data&&pid) data.done=await fetchDone(pid,data.today,c.signal);   // (v9.567)
    return data;
  }catch(e){ return null; }
  finally{ clearTimeout(t); }
}

async function fetchDone(pid,today,signal){
  try{
    const tk=await SY.studentToken(); if(!tk) return null;
    const r=await fetch(`${BASE}/rest/v1/results?profile_id=eq.${encodeURIComponent(pid)}&attempt_no=eq.1&attempted_at=gte.${addDays(weekStart(today),-1)}&select=book_id,chapter_num,attempted_at&limit=1000`,{headers:{apikey:KEY,Authorization:'Bearer '+tk},signal,cache:'no-store'});
    return r.ok?bestRun(await r.json(),today):null;
  }catch(e){ return null; }
}

// ===== (v9.567) اعتماد المالك =====
export const bulkItems=(p)=>(p||[]).filter(x=>!x.suspect);
export function awardsHtml(pending,history,SB){
  if(!pending) return '<div class="card2"><b>✅ اعتماد المهمات</b><p class="hint">شغّل supabase/goal_awards.sql الأول، أو تأكد من النت.</p></div>';
  const bulk=bulkItems(pending), total=bulk.reduce((s,x)=>s+x.coupons,0);
  const row=(t,btns)=>`<div style="border-top:1px solid var(--bg-3);padding:8px 0">${t}<div style="display:flex;gap:6px;margin-top:4px">${btns}</div></div>`;
  const btn=(a,label,data)=>`<button class="btn" style="${SB}" data-a="${a}" ${data}>${label}</button>`;
  const names={approved:'✅ معتمد',rejected:'✖ مرفوض',voided:'↩ ملغي'};
  return `<div class="card2"><b>✅ اعتماد المهمات (${pending.length})</b>
    ${bulk.length?btn('gaAll',`اعتماد الكل: ${bulk.length} · ${total} كوبون`,''):''}
    ${pending.map(x=>row(`<b>${esc(x.student_name)}</b> · ${esc(x.grade||'')}<br><small>أسبوع ${dm(x.week)} · ${x.chapters} إصحاحات (المطلوب ${x.need}) · ${x.coupons} 🪙</small>${x.suspect?'<br><small>⚠️ توقيت غير مطابق — راجع قبل الاعتماد</small>':''}${x.accounts>1?'<br><small>⚠️ الاسم على أكتر من حساب</small>':''}${x.had_stop?'<br><small>ℹ️ الأسبوع ده كان فيه إيقاف</small>':''}`,
      btn('gaOne','اعتماد',`data-k="${esc(x.student_key)}" data-w="${x.week}"`)+btn('gaNo','رفض',`data-k="${esc(x.student_key)}" data-w="${x.week}"`))).join('')||'<p class="hint">مفيش حاجة مستنية.</p>'}
    <details><summary>السجل (${(history||[]).length})</summary>${(history||[]).map(h=>row(`${esc(h.student_name)} · أسبوع ${dm(h.week)} · ${h.coupons} 🪙 · ${names[h.status]}`,
      h.status==='approved'?btn('gaVoid','إلغاء',`data-id="${h.id}"`):btn('gaOne','اعتماد تاني',`data-k="${esc(h.student_key)}" data-w="${h.week}"`))).join('')}</details></div>`;
}

// ===== لوحة المالك =====
const latest=(cfg,k)=>{ const l=(cfg&&cfg.missions&&cfg.missions[k])||[]; return l[l.length-1]||{active:false,base:META[k].base,mult:null,coupons:0,period:'week',note:''}; };
export function ownerHtml(cfg,SB){
  if(!cfg) return '<div class="card2"><b>🎯 المهمات</b><p class="hint">شغّل supabase/goal_missions.sql الأول، أو تأكد من النت.</p></div>';
  const num=(cls,label,v,min)=>`<div class="fld"><label>${label}</label><input class="${cls}" type="number" min="${min}" step="1" dir="ltr" value="${v??''}"></div>`;
  return `<div class="card2"><b>🎯 أهدافي — المهمات</b>
    <p class="hint">أي تعديل يسري من الأحد ${dm(nextSunday(cfg.today))}. «إيقاف الكل» يخفي فورًا. الصرف باعتمادك من «اعتماد المهمات» (للقراءة المتتالية حاليًا).</p>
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
