// (v9.566) «مهامي» — مرحلة 2أ: إعدادات ووصف فقط. لا تقدم ولا صرف كوبونات (2ب).
import {SUPABASE_URL as BASE, SUPABASE_ANON_KEY as KEY} from '../../js/config.js';
import {esc} from '../../js/consts.js';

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
    if(cur&&cur.active){ out.push({...cur,key,starts:null}); continue; }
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

export function missionsHtml(list){
  if(!list.length) return '';
  return `<div class="gl-ms"><h4>🎯 مهامي</h4>${list.map(m=>`<div class="gl-m"><span class="gl-ic">${META[m.key].icon}</span><span class="gl-tx"><b>${esc(describe(m))}</b><small>${esc(periodText(m))} · 🪙 ${Number(m.coupons)||0} كوبون</small>${m.starts?`<small>تبدأ الأحد ${dm(m.starts)}</small>`:''}</span></div>`).join('')}<small class="gl-note">متابعة تقدمك قريباً.</small></div>`;
}

export async function fetchMissions(){
  if(!BASE||!KEY) return null;
  const c=new AbortController(), t=setTimeout(()=>c.abort(),6000);
  try{
    const r=await fetch(BASE+'/rest/v1/rpc/get_goal_missions',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json'},body:'{}',signal:c.signal});
    return r.ok?await r.json():null;
  }catch(e){ return null; }
  finally{ clearTimeout(t); }
}

// ===== لوحة المالك =====
const latest=(cfg,k)=>{ const l=(cfg&&cfg.missions&&cfg.missions[k])||[]; return l[l.length-1]||{active:false,base:META[k].base,mult:null,coupons:0,period:'week',note:''}; };
export function ownerHtml(cfg,SB){
  if(!cfg) return '<div class="card2"><b>🎯 المهمات</b><p class="hint">شغّل supabase/goal_missions.sql الأول، أو تأكد من النت.</p></div>';
  const num=(cls,label,v,min)=>`<div class="fld"><label>${label}</label><input class="${cls}" type="number" min="${min}" step="1" dir="ltr" value="${v??''}"></div>`;
  return `<div class="card2"><b>🎯 أهدافي — المهمات</b>
    <p class="hint">أي تعديل يسري من الأحد ${dm(nextSunday(cfg.today))}. «إيقاف الكل» يخفي فورًا. المرحلة دي وصف بس (التقدم والصرف في 2ب).</p>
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
  let warn=turnedOn?'هتظهر للمخدومين كوصف بس — التقدم والصرف في 2ب.':'';
  const c=next.missions.chapters;
  if(c&&c.active&&target(c)>7) warn+=(warn?'\n':'')+'انتبه: أكتر من 7 إصحاحات، وبينزل 7 بس في الأسبوع.';
  return {error:'',warn};
}
