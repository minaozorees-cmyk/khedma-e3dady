// طبقة المزامنة (المرحلة ٥): تقرأ الطابور (outbox) وترسل لـSupabase عبر REST بـfetch فقط (بلا مكتبات/CDN).
// معزولة تماماً: تغيير الخدمة = استبدال هذا الملف (+ config.js). كل مهمة idempotent (id ثابت + ON CONFLICT DO NOTHING).
// المخدوم يدخل Supabase كمستخدم مجهول (anonymous auth)، والملكية تُربط بـauth.uid().
// (v6) الخادم/المالك: email+password حقيقي → JWT فيه app_metadata.role (staffLogin). الاسترجاع عبر Edge Function "restore" فقط.
import * as db from './db.js';
import {FN} from './functions.js';
import * as A from './auth.js';
import * as ACC from './accounts.js';
import {SUPABASE_URL as BASE,SUPABASE_ANON_KEY as KEY} from './config.js';

export const enabled=()=>!!(BASE&&KEY);
const MAX_TRIES=6;
let running=false, timer=null, delay=0;

class E extends Error{ constructor(status,code,msg){ super(msg||('HTTP '+status)); this.status=status; this.code=code; } }
// أخطاء مؤقتة: نوقف الجولة ونعيد المحاولة لاحقاً بدون عدّ محاولة فاشلة (نت، سيرفر، 401، أو الأب لم يُرفع بعد)
const transient=(e)=>!e.status||e.status>=500||[401,408,429].includes(e.status)||e.code==='23503';

// ===== المصادقة المجهولة =====
const pack=(j,old)=>({access:j.access_token,refresh:j.refresh_token,exp:j.expires_at||Math.floor(Date.now()/1000)+(j.expires_in||3600),uid:(j.user&&j.user.id)||(old&&old.uid)});
async function token(force){
  let a=await db.get('sbAuth');
  if(a&&!force&&a.exp-60>Date.now()/1000) return a;
  if(a&&a.refresh){
    const r=await fetch(BASE+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:a.refresh})});
    if(r.ok){ a={...pack(await r.json(),a),fresh:false}; await db.set('sbAuth',a); return a; }
    if(r.status>=500||r.status===429) throw new E(r.status);
  }
  const r=await fetch(BASE+'/auth/v1/signup',{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:'{}'}); // مستخدم مجهول جديد
  if(!r.ok) throw new E(r.status);
  a={...pack(await r.json()),fresh:true}; await db.set('sbAuth',a); return a;
}
async function api(path,{method='GET',body,prefer}={}){
  const go=(a)=>fetch(BASE+path,{method,headers:{apikey:KEY,Authorization:'Bearer '+a.access,'Content-Type':'application/json',...(prefer?{Prefer:prefer}:{})},body:body==null?undefined:JSON.stringify(body)});
  let r=await go(await token());
  if(r.status===401) r=await go(await token(true));
  return r;
}
async function fail(r){ let j={}; try{ j=await r.json(); }catch(e){} return new E(r.status,j.code,j.message); }
// إدخال idempotent: التكرار على نفس الـid يُتجاهل (لا خطأ)
async function insert(table,row){
  const r=await api(`/rest/v1/${table}?on_conflict=id`,{method:'POST',body:row,prefer:'resolution=ignore-duplicates,return=minimal'});
  if(!r.ok) throw await fail(r);
  return r.status;
}
// (v9.483) تشخيص رفع النتيجة: بيسجّل (محلي / اتبعت / HTTP / اللي السيرفر رجّعه بعد الحفظ) ويظهر في زر «إرسال النتيجة». best-effort: ما بيكسرش الرفع أبداً.
export const resultDiag=()=>db.get('resultDiag').catch(()=>null);
export const finishDiag=(d)=>db.set('finishDiag',d).catch(()=>{});   // (v9.484) ما حسبه finish() لحظة الإنهاء
export const getFinishDiag=()=>db.get('finishDiag').catch(()=>null);
async function diagResult(a,row,info){
  try{
    const d={at:Date.now(),build:APPV,attemptId:a.id,bid:row.book_id,num:row.chapter_num,ageMin:a.at?Math.round((Date.now()-a.at)/60000):null,local:a.durationSec==null?null:a.durationSec,sent:row.duration_sec==null?null:row.duration_sec,http:info.http,attemptNo:row.attempt_no,retried:!!info.retried,read:'؟'};
    if(info.err){ d.err=info.err; }
    else{
      try{ const r=await api(`/rest/v1/results?id=eq.${encodeURIComponent(a.id)}&select=duration_sec`);
        if(r.ok){ const x=await r.json(); d.read=x.length?(x[0].duration_sec==null?null:x[0].duration_sec):'مفيش صف ظاهر'; } else d.read='HTTP '+r.status; }
      catch(e){ d.read='تعذّرت القراءة'; }
    }
    await db.set('resultDiag',d);
  }catch(e){}
}
// بعد استرجاع الحساب على جهاز جديد قد يكون الجهاز فقد ربط الملكية → ندّعي الملف بالكود
async function ensureClaim(){
  const a=await token(); if(!a.fresh) return;
  // (v9.498) claim_profile ممكن يرجّع false من غير خطأ (كود اتغيّر / حساب محذوف / قفل ٥ محاولات في الساعة). قبل كده كنا بنتجاهله ونحفظ fresh=false فنقطع المحاولة للأبد.
  // دلوقتي: false لحساب اترفع للسيرفر = «محتاج كود» (البانر)، ومنكررش المحاولة تلقائياً عليه (عشان ما نقفلوش)، وfresh بيفضل true لحد ما يتحل.
  let waiting=false; const done=new Set(Array.isArray(a.claimed)?a.claimed:[]);
  for(const p of await ACC.allProfiles()){ // (v9.40) كل حسابات الجهاز لازم تتبع نفس الهوية المجهولة
    if(!(p&&p.code)) continue;
    let flagged=false; try{ flagged=ACC.needsCode(p.id); }catch(e){}
    if(flagged){ waiting=true; continue; }
    if(done.has(p.id)) continue;
    const r=await api('/rest/v1/rpc/claim_profile',{method:'POST',body:{p_id:p.id,p_code:p.code}}); if(!r.ok) throw await fail(r);
    let v=true; try{ v=(await r.json()); }catch(e){}
    if(v===false&&p.synced){ waiting=true; try{ await ACC.setNeedsCode(p.id,true); }catch(e){} }   // غير المرفوع (synced=false) false طبيعي: الصف لسه مش موجود
    else{ done.add(p.id); try{ await ACC.setNeedsCode(p.id,false); }catch(e){} }
  }
  if(waiting){ a.claimed=[...done]; await db.set('sbAuth',a); return; }
  delete a.claimed; a.fresh=false; await db.set('sbAuth',a);
}

// ===== معالجات المهام =====
const rankOf=(atts,a)=>atts.filter(x=>x.bookId===a.bookId&&x.chapterNum===a.chapterNum).sort((x,y)=>x.at-y.at).findIndex(x=>x.id===a.id)+1;
async function scrubLocal(p){ Object.assign(p,{synced:true,phone:'',email:'',guardianName:'',guardianPhone:''}); await ACC.saveProfile(p); }
const H={
  async 'profile.create'(j){
    const p=await ACC.profileOf(j.profileId); if(!p) return 'drop'; // (v9.40) حسب صاحب المهمة، لا الحساب النشط
    if(p.synced) return 'done';
    await insert('profiles',{id:p.id,code:p.code,name:p.name,name_norm:A.normName(p.name),phone:p.phone,grade:p.grade,gender:p.gender,
      email:p.email||null,guardian_name:p.guardianName||null,guardian_phone:p.guardianPhone||null,created_at:new Date(p.createdAt).toISOString()});
    // تأكيد السيرفر وصل → فقط الآن تُنفَّذ مهمة المسح المرتبطة (auth.scrubAfterAck تتحقق من after===j.id)
    if(!(await A.scrubAfterAck(j.id,j.profileId))){ const q=await ACC.profileOf(j.profileId); if(q) await ACC.saveProfile({...q,synced:true}); }
    return 'done';
  },
  async 'profile.scrub'(j){
    // المسح الطبيعي يتم داخل scrubAfterAck. هنا حالة السباق فقط: وصل التأكيد قبل إضافة مهمة المسح.
    const p=await ACC.profileOf(j.profileId); if(p&&p.synced) await scrubLocal(p);
    const waiting=(await db.pending()).some(x=>x.id===j.after);
    return waiting?'skip':'done'; // لو مهمة الرفع لم تُؤكد بعد لا نمسح أبداً
  },
  async 'messages.read'(j){ // v9.5: تعليم رسائل كمقروءة (idempotent)
    const r=await api('/rest/v1/rpc/mark_read',{method:'POST',body:{p_profile:j.profileId,p_ids:j.ids}}); if(!r.ok) throw await fail(r); return 'done';
  },
  async 'result.create'(j){
    const R=(await db.get('results'))||{attempts:[]}, a=R.attempts.find(x=>x.id===j.attemptId); if(!a) return 'drop';
    const SA=(await db.get('syncedAttempts'))||{}; if(SA[a.id]) return 'done';
    const row={id:a.id,profile_id:j.profileId,book_id:a.bookId,chapter_num:a.chapterNum,attempt_no:j.attemptNo||a.attemptNo||rankOf(R.attempts,a),
      score:a.score,total:a.total,source:a.source||'finish',answered:a.answered,duration_sec:a.durationSec==null?null:a.durationSec,attempted_at:new Date(a.at).toISOString()};
    // (v9.482) شيلنا الـfallback القديم (PGRST204 ← رفع النتيجة بدون duration_sec بصمت): كان بيضيّع الوقت من غير ما حد يعرف.
    // دلوقتي duration_sec بيتبعت دايماً، وأي فشل بيتسجّل في الكونسول بوضوح. لو السيرفر مش شايف العمود (كاش PostgREST قديم)
    // بنعامله كخطأ مؤقت: النتيجة تفضل في الطابور وتتعاد بتراجع زمني (مش بتموت ومش بتترفع ناقصة) والسبب يظهر في زر الإرسال.
    const ins=async()=>{
      try{ return await insert('results',row); }
      catch(e){
        diagResult(a,row,{err:[e.status,e.code,String(e.message||'').slice(0,60)].filter(Boolean).join(' ')});
        console.error('[sync] result.create فشل رفع النتيجة',{attemptId:a.id,status:e.status,code:e.code,message:e.message,duration_sec:row.duration_sec});
        if(e.code==='PGRST204') throw new E(503,'PGRST204',"PostgREST مش شايف عمود duration_sec — شغّل: notify pgrst, 'reload schema'");
        throw e;
      }
    };
    let http=null, retried=false;
    try{ http=await ins(); }
    catch(e){
      if(e.code!=='23505') throw e; // تعارض على (profile,book,chapter,attempt_no) = رقم محاولة مستخدم على السيرفر: نأخذ التالي
      const r=await api(`/rest/v1/results?profile_id=eq.${j.profileId}&book_id=eq.${encodeURIComponent(a.bookId)}&chapter_num=eq.${a.chapterNum}&select=attempt_no&order=attempt_no.desc&limit=1`);
      if(!r.ok) throw await fail(r); const top=(await r.json())[0];
      row.attempt_no=(top?top.attempt_no:0)+1; http=await ins(); retried=true;
    }
    await diagResult(a,row,{http,retried});
    SA[a.id]=1; await db.set('syncedAttempts',SA); // مفتاح منفصل: sync وحده يكتبه فلا يتعارض مع R.record
    return 'done';
  },
  async 'session.create'(j){ await insert('sessions',{id:j.rid,profile_id:j.profileId,started_at:new Date(j.startedAt).toISOString()}); return 'done'; },
  async 'book_open.create'(j){ await insert('book_opens',{id:j.rid,profile_id:j.profileId,book_id:j.bookId,chapter_num:j.chapterNum,opened_at:new Date(j.openedAt).toISOString()}); return 'done'; }
};

// أي محاولة محلية لا توجد لها مهمة ولم تُرفع (مثلاً انقطع التطبيق بين حفظها وإضافة المهمة) تُضاف للطابور
async function reconcile(p){
  if(!p) return;
  const R=(await db.get('results'))||{attempts:[]}, SA=(await db.get('syncedAttempts'))||{};
  const have=new Set((await db.pending()).filter(j=>j.type==='result.create').map(j=>j.attemptId));
  for(const a of R.attempts){
    if((a.profileId&&a.profileId!==p.id)||SA[a.id]||have.has(a.id)) continue;
    await db.queue({type:'result.create',attemptId:a.id,profileId:p.id,attemptNo:a.attemptNo});
  }
}

// ===== التشغيل =====
let curJob='';   // v9.10: لتشخيص آخر فشل (يُعرض في زر الإرسال)
async function pass(){
  curJob='reconcile';
  if((await A.getRole())==='student') for(const p of await ACC.allProfiles()) await reconcile(p); // جلسة خادم/مالك لا تُصعّد نتائج ملف مخدوم على نفس الجهاز
  const jobs=(await db.pending()).filter(j=>!j.dead&&H[j.type]);
  if(!jobs.length) return;
  curJob='auth'; await ensureClaim();
  for(const j of jobs){ // بالترتيب: profile.create قبل نتائجه
    curJob=j.type;
    try{ const res=await H[j.type](j); if(res==='done'||res==='drop'){ await db.unqueue(j.id); await healed(j); } }
    catch(e){
      if(transient(e)) throw e;
      // (v9.498) 42501 = الجهاز مش المالك الحالي للحساب: ربط صامت بالكود المحلي، ولو نجح نعيد المحاولة مرة واحدة على طول
      if(String(e.code)==='42501'&&(await relink(j))){
        try{ const r2=await H[j.type](j); if(r2==='done'||r2==='drop'){ await db.unqueue(j.id); await healed(j); continue; } }
        catch(e2){ if(transient(e2)) throw e2; e=e2; }
      }
      j.tries=(j.tries||0)+1; j.lastErr=String(e.code||e.status||e.message).slice(0,60); if(j.tries>=MAX_TRIES) j.dead=true; // لا نحذف أبداً: تبقى للمراجعة
      await db.putJob(j);
    }
  }
}
export async function run(){
  if(!enabled()||running||(typeof navigator!=='undefined'&&navigator.onLine===false)) return;
  running=true;
  try{ await pass(); delay=0; await db.del('syncErr').catch(()=>{}); }
  catch(e){ delay=Math.min(300000,delay?delay*3:5000); kick(delay);
    try{ await db.set('syncErr',{at:Date.now(),job:curJob,status:e&&e.status||0,code:(e&&e.code)||'',msg:String((e&&e.message)||'').slice(0,100)}); }catch(x){} } // 5ث ثم ١٥ ثم ٤٥... حتى ٥ دقائق
  finally{ running=false; }
}
export function kick(ms=500){ clearTimeout(timer); timer=setTimeout(()=>{ run(); },ms); }
// (v9.3) إرسال يدوي بزر "إرسال": يشغّل جولة المزامنة فوراً وينتظر نتيجتها. الإرسال التلقائي (kick/online/كل ٢ دقيقة) يفضل شغّال كما هو
// كاحتياطي، فلو مفيش نت النتيجة تفضل في الطابور وتتبعت لوحدها بعدين. يرجع {state:'off'|'offline'|'pending'|'done',pending,dead}.
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
export async function flush(){
  if(!enabled()) return {state:'off',pending:0,dead:0};
  if(offline()) return {state:'offline',...(await stats())};
  clearTimeout(timer);
  for(let i=0;i<50&&running;i++) await sleep(300);   // لو فيه جولة شغّالة نستناها
  await run();
  for(let i=0;i<50&&running;i++) await sleep(300);
  const s=await stats(); let err='';
  if(s.pending||s.dead){
    const e0=await db.get('syncErr'), e=e0&&!BG_TYPES.has(e0.job)?e0:null, lj=(await db.pending()).filter(x=>x.lastErr&&fg(x)).pop();   // (v9.500) مهام الخلفية مش سبب يتعرض
    err=e?`${e.job} · ${[e.status,e.code,e.msg].filter(Boolean).join(' ')}`:(lj?`${lj.type} · ${lj.lastErr}`:'');
  }
  const archived=s.pending?null:await accountArchived();   // (v9.494)
  return {state:s.pending?'pending':'done',...s,err,archived};
}
// (v9.500) مهام الخلفية (سجل جلسة / فتح إصحاح) مش بتتحسب على المخدوم: موتها بـ42501 ما لازم يطلّع رسالة «الربط» الحمرا والنتيجة اتبعتت 201. بتظهر في «تفاصيل الرفع» (queueInfo) بس.
export const BG_TYPES=new Set(['session.create','book_open.create']);
const fg=(j)=>!BG_TYPES.has(j.type);
export const stats=async()=>{ const j=(await db.pending()).filter(fg); return {pending:j.filter(x=>!x.dead).length,dead:j.filter(x=>x.dead).length}; };
// (v9.494) هل حساب المخدوم على الجهاز ده اتأرشف؟ المخدوم بيقدر يقرا صف حسابه حتى لو مؤرشف (profiles_select_own).
// ملاحظة: رفع النتايج بيشتغل عادي للحساب المؤرشف (owns_profile مش بيشترط archived)، لكن نتايجه ما بتظهرش للخدام ولا بتتحسب. عشان كده بنبلّغ المخدوم.
// true/false = عرفنا، null = ما نعرفش (مش مخدوم، مفيش نت، المزامنة مقفولة، خطأ): في كل الحالات دي ما نعرضش حاجة.
export async function accountArchived(){
  try{
    if(!enabled()||offline()||(await A.getRole())!=='student') return null;
    const p=await A.activeProfile(); if(!p||!p.id) return null;
    const r=await api(`/rest/v1/profiles?id=eq.${encodeURIComponent(p.id)}&select=archived_at&limit=1`);
    if(!r.ok) return null;
    const rows=await r.json(); return Array.isArray(rows)&&rows.length?!!rows[0].archived_at:null;
  }catch(e){ return null; }
}

// ===== سجلات إضافة فقط (جلسة / فتح إصحاح) — لا تُسجَّل لو المزامنة غير مفعّلة، حتى لا يكبر الطابور =====
const stu=async()=>{ const p=await A.activeProfile(); return p&&(await A.getRole())==='student'&&enabled()?p:null; };
export async function logSession(){
  try{ const p=await stu(); if(!p) return; const t=await db.get('lastSessionAt'); if(t&&Date.now()>=t&&Date.now()-t<30*60000) return;
    await db.set('lastSessionAt',Date.now()); await db.queue({type:'session.create',rid:crypto.randomUUID(),profileId:p.id,startedAt:Date.now()}); }catch(e){}
}
// v6: throttle ٣٠ دقيقة لكل (سفر، إصحاح) عبر مفتاح kv منفصل
export async function logOpen(bookId,chapterNum){
  try{ const p=await stu(); if(!p) return;
    const k=`lastOpen_${bookId}_${chapterNum}`, t=await db.get(k); if(t&&Date.now()>=t&&Date.now()-t<30*60000) return;
    await db.set(k,Date.now()); await db.queue({type:'book_open.create',rid:crypto.randomUUID(),profileId:p.id,bookId,chapterNum,openedAt:Date.now()}); }catch(e){}
}

// ===== استرجاع الحساب على جهاز جديد (يربط auth.setRemoteRestore) =====
const PAGE=1000, CAP=5000; // PostgREST في Supabase يقصّ الرد عند ١٠٠٠ صف افتراضياً، فنجلب صفحات بـoffset حتى CAP
async function pullResults(p){
  const rows=[];
  for(let off=0;off<CAP;off+=PAGE){
    const get=(c)=>api(`/rest/v1/results?profile_id=eq.${p.id}&select=${c}&order=attempted_at.asc,id.asc&limit=${Math.min(PAGE,CAP-off)}&offset=${off}`);
    let r=await get('id,book_id,chapter_num,attempt_no,score,total,source,answered,duration_sec,attempted_at');
    if(r.status===400) r=await get('id,book_id,chapter_num,attempt_no,score,total,source,answered,attempted_at'); // قبل تشغيل SQL الوقت
    if(!r.ok) break;
    const part=await r.json(); rows.push(...part); if(part.length<PAGE) break;
  }
  // TODO: pagination — لو تخطّت نتائج المخدوم الواحد CAP (٥٠٠٠) استخدم keyset على (attempted_at,id)
  if(!rows.length) return;
  const R=(await db.get('results'))||{attempts:[]}, SA=(await db.get('syncedAttempts'))||{}, have=new Set(R.attempts.map(a=>a.id));
  for(const x of rows){ SA[x.id]=1; if(!have.has(x.id)) R.attempts.push({id:x.id,profileId:p.id,bookId:x.book_id,chapterNum:x.chapter_num,attemptNo:x.attempt_no,score:x.score,total:x.total,source:x.source,answered:x.answered,durationSec:x.duration_sec==null?null:x.duration_sec,at:Date.parse(x.attempted_at)}); }
  await db.set('results',R); await db.set('syncedAttempts',SA);
}
// v6: الاسترجاع عبر Edge Function "restore" (حدّ IP + حدّ auth_uid داخل الدالة). دالة RPC القديمة سُحبت صلاحيتها.
// يرجع: profile | null (لا تطابق) | {error:'locked'|'offline'|'unavailable'}
export async function remoteRestore(name,code){
  if(!enabled()) return {error:'unavailable'};
  if(typeof navigator!=='undefined'&&navigator.onLine===false) return {error:'offline'};
  try{
    const go=(a)=>fetch(BASE+'/functions/v1/'+FN['restore'],{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+a.access,'Content-Type':'application/json'},body:JSON.stringify({name:A.normName(name),code})});
    let r=await go(await token()); if(r.status===401) r=await go(await token(true));
    let j={}; try{ j=await r.json(); }catch(e){}
    if(r.status===429||j.error==='locked') return {error:'locked'};
    if(r.status===404&&j.error==='mismatch') return null; // 404 بلا error=mismatch = الدالة غير منشورة
    if(!r.ok||!j.profile||!j.profile.id) return {error:'unavailable'};
    const x=j.profile; // الرد هوية فقط، بلا بيانات اتصال
    const a=await db.get('sbAuth'); if(a&&a.fresh){ a.fresh=false; await db.set('sbAuth',a); } // الدالة ربطت الملف بالهوية الحالية
    const p={id:x.id,code:x.code,name:x.name,grade:x.grade,gender:x.gender,phone:'',email:'',guardianName:'',guardianPhone:'',createdAt:Date.parse(x.created_at)||Date.now(),synced:true};
    await pullResults(p); // لازم قبل أي محاولة جديدة، حتى لا تتكرر أرقام المحاولات
    try{ await ACC.setNeedsCode(p.id,false); await reviveDeadTasks(p.id); kick(300); }catch(e){}   // (v9.498) الدالة ربطت الجهاز: نشيل «محتاج كود» ونحيي المهام الميتة
    return p;
  }catch(e){ return {error:'offline'}; }
}

// (v9.525) بوابة التسجيل المكرر (Edge Function name-check): نفس الاسم + الصف موجودين على السيرفر؟
// يرجع {state:'skip'|'free'|'pending'|'approved'|'rejected'|'unavailable'} (+ id / expired / hours). skip = مفيش سيرفر مضبوط. أي فشل = unavailable (التسجيل بيوقف).
export async function dupGate({name,grade,phone}){
  if(!enabled()) return {state:'skip'};
  if(typeof navigator!=='undefined'&&navigator.onLine===false) return {state:'unavailable'};
  try{
    const go=(a)=>fetch(BASE+'/functions/v1/'+FN['name-check'],{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+a.access,'Content-Type':'application/json'},body:JSON.stringify({action:'gate',name,grade,phone})});
    let r=await go(await token()); if(r.status===401) r=await go(await token(true));
    let j={}; try{ j=await r.json(); }catch(e){}
    if(!r.ok||!j||!['free','pending','approved','rejected'].includes(j.state)) return {state:'unavailable'};
    return j;
  }catch(e){ return {state:'unavailable'}; }
}
// بعد اكتمال التسجيل بموافقة المالك: تعليم الموافقة «مستهلكة» (best-effort؛ فشلها ما بيعطّلش المخدوم)
export async function dupConsume(id){
  if(!enabled()||!id||(typeof navigator!=='undefined'&&navigator.onLine===false)) return false;
  try{
    const go=(a)=>fetch(BASE+'/functions/v1/'+FN['name-check'],{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+a.access,'Content-Type':'application/json'},body:JSON.stringify({action:'consume',id})});
    let r=await go(await token()); if(r.status===401) r=await go(await token(true));
    return r.ok;
  }catch(e){ return false; }
}

// ===== (v6) دخول الخادم/المالك =====
// email+password حقيقي (ليس مجهولاً). الدور يُقرأ من app_metadata.role في الـJWT الذي أصدره Supabase؛ لا يمكن للمستخدم تعيينه.
// كلمة السر لا تُخزَّن أبداً؛ نخزّن فقط access/refresh في kv.staff (يُمسح بالخروج). الصلاحيات الفعلية تفرضها RLS مهما عُدّل في الواجهة.
const claims=(jwt)=>{ try{ return JSON.parse(atob(String(jwt).split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))); }catch(e){ return {}; } };
const staffRoleOf=(jwt)=>{ const c=claims(jwt), r=(c.app_metadata||{}).role; return !c.is_anonymous&&A.STAFF.includes(r)?r:null; };
const staffPack=(j,role)=>({role,uid:(j.user&&j.user.id)||claims(j.access_token).sub,access:j.access_token,refresh:j.refresh_token,exp:j.expires_at||Math.floor(Date.now()/1000)+(j.expires_in||3600),
  mustChange:!!(claims(j.access_token).user_metadata||{}).must_change_password,
  name:String((claims(j.access_token).user_metadata||{}).name||'')}); // v9.2: كلمة سر مؤقتة ⇒ تغيير إجباري (علَم واجهة فقط)
const offline=()=>typeof navigator!=='undefined'&&navigator.onLine===false;

export async function staffLogin(email,password){
  if(!enabled()) return {ok:false,reason:'unavailable'};
  if(offline()) return {ok:false,reason:'offline'};
  let r; try{ r=await fetch(BASE+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({email:String(email||'').trim(),password:String(password||'')})}); }
  catch(e){ return {ok:false,reason:'offline'}; }
  if(r.status===429) return {ok:false,reason:'rate'};
  if(!r.ok) return {ok:false,reason:r.status>=500?'server':'bad'};
  const j=await r.json(), role=staffRoleOf(j.access_token);
  if(!role){ // دخول صحيح لكن الحساب بلا دور خادم/مالك: لا نحتفظ بالجلسة
    try{ await fetch(BASE+'/auth/v1/logout',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+j.access_token}}); }catch(e){}
    return {ok:false,reason:'noRole'};
  }
  await db.set('staff',staffPack(j,role));
  dispatchEvent(new Event('lawha:role'));
  touchStaffSeen(0);   // v9.514: أول نشاط بعد الدخول (من غير انتظار)، صامت
  return {ok:true,role};
}
export async function staffLogout(){
  const s=await db.get('staff'); await db.del('staff'); await db.del('resultsBoard'); try{ await db.del('boardExtras'); }catch(e){} // v8: كاش النتائج فيه أسماء مخدومين؛ يُمسح مع الخروج (v9.515: وكاش المسجّلين كمان)
  // نمسح محلياً دائماً، حتى لو فشل الاتصال
  if(s&&s.access&&!offline()){ try{ await fetch(BASE+'/auth/v1/logout',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+s.access}}); }catch(e){} }
  dispatchEvent(new Event('lawha:role'));
}
// يرجع جلسة صالحة {access,role,uid} أو null (لا جلسة / سُحبت). فشل الشبكة يرمي E (الجلسة تبقى).
let staffBusy=null;
export function staffAuth(force){ return staffBusy||(staffBusy=(async()=>{
  try{
    let s=await db.get('staff'); if(!s) return null;
    if(!force&&s.exp-60>Date.now()/1000) return s;
    let r; try{ r=await fetch(BASE+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:s.refresh})}); }
    catch(e){ throw new E(0); }
    if(r.ok){ const j=await r.json(), role=staffRoleOf(j.access_token);
      if(!role){ await db.del('staff'); return null; } // الدور اتسحب من الحساب
      s=staffPack(j,role); await db.set('staff',s); return s; }
    if(r.status>=500||r.status===408||r.status===429) throw new E(r.status);
    await db.del('staff'); return null; // الـrefresh token مرفوض (انتهى/سُحب)
  } finally{ staffBusy=null; }
})()); }
// (v9.514) «آخر نشاط» للطاقم: RPC touch_staff_seen (جدول staff_activity). auth.last_sign_in_at مش بيتحدّث مع تجديد التوكن، فده المصدر الدقيق.
// الفاصل يتحدد من المنادي: ٣٠ دقيقة عند فتح التطبيق، ٢٥ عند رجوعه ظاهر، ٠ بعد الدخول. بيتخزّن لكل حساب (uid) عشان تبديل الحساب على نفس الجهاز ما يعطّلش. الفشل صامت (أوفلاين / SQL لسه ما اتشغّلش).
const SEEN_KEY='staffSeenAt'; let seenBusy=false;
export async function touchStaffSeen(minGapMs=30*60000){
  if(seenBusy) return false; seenBusy=true;
  try{
    if(!enabled()||offline()) return false;
    const s=await db.get('staff'); if(!s||!s.uid) return false;
    const last=await db.get(SEEN_KEY), now=Date.now();
    if(minGapMs>0&&last&&last.u===s.uid&&now>=last.t&&now-last.t<minGapMs) return false;
    const r=await staffApi('/rest/v1/rpc/touch_staff_seen',{method:'POST',body:{}});
    if(!r.ok) return false;
    await db.set(SEEN_KEY,{u:s.uid,t:now}); return true;
  }catch(e){ return false; }
  finally{ seenBusy=false; }
}
// طلب REST بصلاحيات الخادم/المالك (للمرحلة ٧: لوحة التميز تقرأ results_first)
export async function staffApi(path,opts={}){
  const s=await staffAuth(false); if(!s) throw new E(401);
  const go=(t)=>fetch(BASE+path,{method:opts.method||'GET',headers:{apikey:KEY,Authorization:'Bearer '+t,'Content-Type':'application/json',...(opts.prefer?{Prefer:opts.prefer}:{})},body:opts.body==null?undefined:JSON.stringify(opts.body)});
  let r=await go(s.access);
  if(r.status===401){ const n=await staffAuth(true); if(!n) throw new E(401); r=await go(n.access); }
  return r;
}

// ===== (v9.5) رسائل المخدوم: RPC my_messages لملفه فقط. يرجع قائمة أو null (أوفلاين/فشل) =====
export async function inboxFetch(profileId){
  if(!enabled()||offline()) return null;
  try{ try{ await ensureClaim(); }catch(e){}
    const r=await api('/rest/v1/rpc/my_messages',{method:'POST',body:{p_profile:profileId}});
    return r.ok?await r.json():null;
  }catch(e){ return null; }
}
// ===== (v9.549) رصيد كوبونات المخدوم: RPC my_coupon_balance لملفه فقط. يرجع الرد، أو false (الدالة لسه ما اتشغّلتش: 404)، أو null (أوفلاين/فشل) =====
export async function couponFetch(profileId){
  if(!enabled()||offline()) return null;
  try{ try{ await ensureClaim(); }catch(e){}
    const r=await api('/rest/v1/rpc/my_coupon_balance',{method:'POST',body:{p_profile:profileId}});
    return r.ok?await r.json():r.status===404?false:null;
  }catch(e){ return null; }
}
// ===== (v9.523) الثلاثة الأوائل لكل سفر جاري (حسابي): RPC top3_for_books. يرجع {bookId:[{pos,name,grade,score,total,done}]} أو null (أوفلاين/فشل مؤقت) أو false (الدالة مش موجودة: 404) =====
// السيرفر بيرجّع أول ٣ بس وبدون وقت الحل. أي فشل = null والمستدعي يكمّل بالكاش.
// (v9.544) بقت بتاخد الصف: الثلاثة الأوائل من نفس صف المخدوم بس (RPC top3_for_books_grade)
export async function top3Fetch(bookIds,grade){
  const ids=[...new Set((Array.isArray(bookIds)?bookIds:[]).map(String).filter(Boolean))].slice(0,6);
  if(!ids.length||!grade||!enabled()||offline()) return null;
  try{ try{ await ensureClaim(); }catch(e){}
    const r=await api('/rest/v1/rpc/top3_for_books_grade',{method:'POST',body:{p_books:ids,p_grade:String(grade)}});
    if(r.status===404) return false;   // الدالة مش موجودة على السيرفر (اتشالت بالرجوع أو الـSQL ما اتشغّلش): المستدعي يمسح الكاش ويخفي الكارت
    if(!r.ok) return null;
    const rows=await r.json(); if(!Array.isArray(rows)) return null;
    const out={}; ids.forEach((b)=>{ out[b]=[]; });
    for(const x of rows){ if(x&&out[x.book_id]&&x.pos>=1&&x.pos<=3) out[x.book_id].push({pos:Number(x.pos),name:String(x.name||''),grade:String(x.grade||''),score:Number(x.score)||0,total:Number(x.total)||0,done:Number(x.done)||0}); }
    return out;
  }catch(e){ return null; }
}
// ===== (v9.2) طلبات "نسيت كلمة السر": INSERT مفتوح للـanon (سياسة RLS بشروط)، بلا قراءة. =====
export async function submitRequest({type='password_reset',name='',contact='',message=''}){
  if(!enabled()) return {ok:false,reason:'unavailable'};
  if(offline()) return {ok:false,reason:'offline'};
  try{
    const r=await fetch(BASE+'/rest/v1/requests',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json',Prefer:'return=minimal'},
      body:JSON.stringify({type,requester_name:name||null,requester_contact:contact,message:message||null})});
    if(r.ok) return {ok:true};
    let j={}; try{ j=await r.json(); }catch(e){}
    if(j&&j.message==='duplicate') return {ok:true,dup:true};   // طلب معلّق بنفس الإيميل: نعامله كنجاح (لا نكشف شيئاً)
    if(j&&j.message==='full') return {ok:false,reason:'busy'};
    return {ok:false,reason:r.status===429?'rate':(r.status>=500?'server':'bad')};
  }catch(e){ return {ok:false,reason:'offline'}; }
}
// المالك فقط: يعدّل كلمة سر حساب عبر Edge Function reset-password (service_role داخلها فقط). لا تُرجع كلمة السر.
export async function resetPassword(email,password){
  let s; try{ s=await staffAuth(false); }catch(e){ return {ok:false,reason:'offline'}; }
  if(!s) return {ok:false,reason:'auth'};
  try{
    const r=await fetch(BASE+'/functions/v1/'+FN['reset-password'],{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+s.access,'Content-Type':'application/json'},body:JSON.stringify({email,new_password:password})});
    let j={}; try{ j=await r.json(); }catch(e){}
    if(r.ok&&j.ok) return {ok:true};
    return {ok:false,reason:j.error||(r.status===404?'nofn':'server')};
  }catch(e){ return {ok:false,reason:'offline'}; }
}
// (v9.6) المالك فقط: إدارة حسابات الطاقم عبر Edge Function staff-admin (list/create/set_role/set_active). ترجع {ok,...} أو {ok:false,reason}.
export async function staffAdmin(payload){
  let s; try{ s=await staffAuth(false); }catch(e){ return {ok:false,reason:'offline'}; }
  if(!s) return {ok:false,reason:'auth'};
  try{
    const r=await fetch(BASE+'/functions/v1/'+FN['staff-admin'],{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+s.access,'Content-Type':'application/json'},body:JSON.stringify(payload)});
    let j={}; try{ j=await r.json(); }catch(e){}
    if(r.ok&&j.ok) return j;
    return {ok:false,reason:j.error||(r.status===404?'nofn':'server')};
  }catch(e){ return {ok:false,reason:'offline'}; }
}
// ===== (v9.45) الإشعارات الفعلية (Web Push): تسجيل اشتراك الجهاز + إشعار تجريبي. الإرسال الفعلي من Edge Function "push-send" =====
const pushWhy=(f)=>f.code==='42501'?'not_owner':(f.status===404||f.code==='PGRST202'||f.code==='42883'||f.code==='42P01')?'nosql':'server';
export async function pushSubscribe(profileId,sub){
  if(!enabled()||offline()) return {ok:false,reason:'offline'};
  try{ try{ await ensureClaim(); }catch(e){}
    const j=sub&&sub.toJSON?sub.toJSON():(sub||{}), k=j.keys||{};
    if(!j.endpoint||!k.p256dh||!k.auth) return {ok:false,reason:'subscribe'};
    const r=await api('/rest/v1/rpc/push_subscribe',{method:'POST',body:{p_profile:profileId,p_endpoint:j.endpoint,p_p256dh:k.p256dh,p_auth:k.auth,p_ua:String(navigator.userAgent||'').slice(0,300)}});
    return r.ok?{ok:true}:{ok:false,reason:pushWhy(await fail(r))};
  }catch(e){ return {ok:false,reason:'offline'}; }
}
export async function pushUnsubscribe(profileId,endpoint){
  if(!enabled()||offline()) return {ok:false,reason:'offline'};
  try{ try{ await ensureClaim(); }catch(e){}
    const r=await api('/rest/v1/rpc/push_unsubscribe',{method:'POST',body:{p_profile:profileId,p_endpoint:endpoint}});
    return r.ok?{ok:true}:{ok:false,reason:pushWhy(await fail(r))};
  }catch(e){ return {ok:false,reason:'offline'}; }
}
export async function pushStatus(profileId,endpoint){   // true/false، أو null لو تعذّر السؤال (نت/SQL ناقص)
  if(!enabled()||offline()) return null;
  try{ try{ await ensureClaim(); }catch(e){}
    const r=await api('/rest/v1/rpc/push_status',{method:'POST',body:{p_profile:profileId,p_endpoint:endpoint}});
    return r.ok?(await r.json())===true:null;
  }catch(e){ return null; }
}
async function pushFn(jwt,payload){
  try{
    const r=await fetch(BASE+'/functions/v1/'+FN['push-send'],{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+jwt,'Content-Type':'application/json'},body:JSON.stringify(payload)});
    let j={}; try{ j=await r.json(); }catch(e){}
    if(r.ok) return j.ok?{ok:true,...j}:{ok:false,reason:j.removed?'gone':'failed',...j};
    return {ok:false,reason:j.error||(r.status===404?'nofn':'server')};
  }catch(e){ return {ok:false,reason:'offline'}; }
}
export async function pushTest(endpoint){   // المخدوم: إشعار تجريبي لجهازه فقط
  if(!enabled()||offline()) return {ok:false,reason:'offline'};
  try{ const a=await token(); return await pushFn(a.access,{action:'test',endpoint}); }catch(e){ return {ok:false,reason:'offline'}; }
}
export async function pushSend(payload){    // المالك: ping | test_profile | test_all | dispatch_preview | digest_preview ؛ وأي طاقم: staff_test | my_missed
  let s; try{ s=await staffAuth(false); }catch(e){ return {ok:false,reason:'offline'}; }
  if(!s) return {ok:false,reason:'auth'};
  return pushFn(s.access,payload);
}
// ===== (v9.48) إشعارات الخدام (ملخص المخدومين): نفس فكرة المخدوم لكن بجلسة الطاقم. الهوية من auth.uid() جوه دوال السيرفر، مفيش معرّف بيتبعت من هنا =====
const pushWhyStaff=(f)=>f.code==='42501'?'not_staff':(f.status===404||f.code==='PGRST202'||f.code==='42883'||f.code==='42P01')?'nosql':'server';
const staffErr=(e)=>e&&e.status===401?'auth':'offline';
export async function pushSubscribeStaff(sub){
  if(!enabled()||offline()) return {ok:false,reason:'offline'};
  try{
    const j=sub&&sub.toJSON?sub.toJSON():(sub||{}), k=j.keys||{};
    if(!j.endpoint||!k.p256dh||!k.auth) return {ok:false,reason:'subscribe'};
    const r=await staffApi('/rest/v1/rpc/push_subscribe_staff',{method:'POST',body:{p_endpoint:j.endpoint,p_p256dh:k.p256dh,p_auth:k.auth,p_ua:String(navigator.userAgent||'').slice(0,300)}});
    return r.ok?{ok:true}:{ok:false,reason:pushWhyStaff(await fail(r))};
  }catch(e){ return {ok:false,reason:staffErr(e)}; }
}
export async function pushUnsubscribeStaff(endpoint){
  if(!enabled()||offline()) return {ok:false,reason:'offline'};
  try{
    const r=await staffApi('/rest/v1/rpc/push_unsubscribe_staff',{method:'POST',body:{p_endpoint:endpoint}});
    return r.ok?{ok:true}:{ok:false,reason:pushWhyStaff(await fail(r))};
  }catch(e){ return {ok:false,reason:staffErr(e)}; }
}
export async function pushStatusStaff(endpoint){   // true/false، أو null لو تعذّر السؤال (نت/SQL ناقص)
  if(!enabled()||offline()) return null;
  try{
    const r=await staffApi('/rest/v1/rpc/push_status_staff',{method:'POST',body:{p_endpoint:endpoint}});
    return r.ok?(await r.json())===true:null;
  }catch(e){ return null; }
}
export async function myAssignedCount(){   // عدد المخدومين المسندين للحساب الحالي، أو null لو تعذّر
  if(!enabled()||offline()) return null;
  try{ const r=await staffApi('/rest/v1/rpc/my_assigned_count',{method:'POST',body:{}}); if(!r.ok) return null; const n=await r.json(); return Number.isInteger(n)?n:null; }catch(e){ return null; }
}
export const pushStaffTest=(endpoint)=>pushSend({action:'staff_test',endpoint});   // إشعار تجريبي لجهاز الخادم نفسه
export const pushMyMissed=(hours)=>pushSend({action:'my_missed',hours});            // مخدومي الخادم المسندين له اللي ما فتحوا الإصحاح (حسب الدالة)
// تغيير كلمة سر الحساب الحالي (GoTrue PUT /auth/v1/user) وإزالة علَم "كلمة مؤقتة".
export async function changePassword(password){
  let s; try{ s=await staffAuth(false); }catch(e){ return {ok:false,reason:'offline'}; }
  if(!s) return {ok:false,reason:'auth'};
  try{
    const r=await fetch(BASE+'/auth/v1/user',{method:'PUT',headers:{apikey:KEY,Authorization:'Bearer '+s.access,'Content-Type':'application/json'},body:JSON.stringify({password,data:{must_change_password:false}})});
    if(!r.ok){ let j={}; try{ j=await r.json(); }catch(e){}
      return {ok:false,reason:r.status===401?'auth':r.status===422?(/different/i.test(j.msg||j.message||'')?'same':'weak'):(r.status>=500?'server':'bad')}; }
    const cur=await db.get('staff'); if(cur) await db.set('staff',{...cur,mustChange:false});
    return {ok:true};
  }catch(e){ return {ok:false,reason:'offline'}; }
}

// ===== (v8) لوحة التميز المباشرة: results_first_staff بجلسة الخادم/المالك =====
// يرجع {rows,at,fromCache,error?,truncated?}. أوفلاين/فشل → آخر نسخة محفوظة (kv.resultsBoard). error: 'auth'|'offline'|'server'|'none'
const RB_PAGE=1000, RB_CAP=20000;
const RB_COLS='profile_id,name,grade,gender,book_id,title,chapter_num,first_score,first_total,first_attempted_at,attempts,first_duration_sec';
const RB_COLS_OLD='profile_id,name,grade,gender,book_id,title,chapter_num,first_score,first_total,first_attempted_at,attempts'; // قبل تشغيل SQL الوقت
export async function resultsFirst({refresh=true}={}){
  const cached=await db.get('resultsBoard');
  const fb=(error)=>({rows:cached?cached.rows:[],at:cached?cached.at:0,fromCache:true,truncated:!!(cached&&cached.truncated),error});
  if(!refresh||!enabled()||offline()) return fb(cached?undefined:'offline');
  try{
    const rows=[]; let truncated=false, oldCols=false;
    for(let off=0;;off+=RB_PAGE){
      if(off>=RB_CAP){ truncated=true; break; }
      const q=(cols)=>staffApi(`/rest/v1/results_first_staff?select=${cols}&order=profile_id.asc,book_id.asc,chapter_num.asc&limit=${RB_PAGE}&offset=${off}`);
      let r=await q(oldCols?RB_COLS_OLD:RB_COLS);
      if(r.status===400&&!oldCols){ oldCols=true; r=await q(RB_COLS_OLD); } // العمود الجديد غير موجود بعد على السيرفر
      if(!r.ok) throw new E(r.status);
      const part=await r.json(); rows.push(...part); if(part.length<RB_PAGE) break;
    }
    const out={rows,at:Date.now(),truncated}; await db.set('resultsBoard',out);
    return {...out,fromCache:false};
  }catch(e){ return fb(e.status===401||e.status===403?'auth':(!e.status?'offline':'server')); }
}
// TODO: keyset pagination بدل offset لو زاد العدد عن RB_CAP.

// ===== (v9.515) قايمة المسجّلين + مواعيد الإصحاحات للوحة النتائج المباشرة (قراءة بس، بجلسة الطاقم؛ RLS بيحدد النطاق) =====
// عشان اللوحة تعرض «لم يحل» ومقام الالتزام = الإصحاحات المفتوحة. أعمدة محددة بس: مفيش تليفونات/إيميلات/أكواد.
// يرجع {roster,access,at,fromCache,error?,truncated?}. أوفلاين/فشل → آخر نسخة محفوظة (kv.boardExtras)؛ ومفيش نسخة → roster:null. error: 'auth'|'offline'|'server'
const BX_PAGE=1000, BX_CAP=5000;
export async function boardExtras({refresh=true}={}){
  let cached; try{ cached=await db.get('boardExtras'); }catch(e){ cached=undefined; }
  const fb=(error)=>({roster:cached?cached.roster:null,access:cached?cached.access:[],at:cached?cached.at:0,fromCache:true,truncated:!!(cached&&cached.truncated),error});
  if(!refresh||!enabled()||offline()) return fb(cached?undefined:'offline');
  try{
    const pull=async(path)=>{
      const out=[]; let trunc=false;
      for(let off=0;;off+=BX_PAGE){
        if(off>=BX_CAP){ trunc=true; break; }
        const r=await staffApi(`${path}&limit=${BX_PAGE}&offset=${off}`);
        if(!r.ok) throw new E(r.status);
        const part=await r.json(); out.push(...part); if(part.length<BX_PAGE) break;
      }
      return {rows:out,trunc};
    };
    const pr=await pull('/rest/v1/profiles?select=id,name,grade,gender&deleted_at=is.null&archived_at=is.null&order=id.asc');
    const ac=await pull('/rest/v1/chapter_access?select=book_id,chapter_num,opens_at,closes_at&order=book_id.asc,chapter_num.asc');
    const out={roster:pr.rows,access:ac.rows,at:Date.now(),truncated:pr.trunc||ac.trunc};
    try{ await db.set('boardExtras',out); }catch(e){}
    return {...out,fromCache:false};
  }catch(e){ return fb(e.status===401||e.status===403?'auth':(!e.status?'offline':'server')); }
}

// ===== (v7) الأسفار من السيرفر (قراءة عامة بمفتاح anon؛ لا حاجة لهوية مجهولة) =====
// يرجع null لو الخدمة معطّلة/أوفلاين/فشل الطلب (فيرجع المستدعي للكاش ثم الملفات المحلية).
async function pub(path){
  if(!enabled()||offline()) return null;
  const c=new AbortController(), t=setTimeout(()=>c.abort(),6000);
  try{ const r=await fetch(BASE+path,{headers:{apikey:KEY,Authorization:'Bearer '+KEY},signal:c.signal}); return r.ok?await r.json():null; }
  catch(e){ return null; } finally{ clearTimeout(t); }
}
export const votdList=()=>pub('/rest/v1/votd_verses?select=id,ref,text,note&order=id'); // v9.20: آيات أضافها المالك (المفعّلة فقط تظهر لغيره عبر RLS)
export const booksList=()=>pub('/rest/v1/books?select=id,title,read_minutes,updated_at&order=id');
export async function booksGet(id){ const x=await pub(`/rest/v1/books?id=eq.${encodeURIComponent(id)}&select=data`); return x&&x[0]&&x[0].data?x[0].data:null; }

// ===== (v9.21) مواعيد وأكواد الإصحاحات =====
// accessSyncTimes (accessList سابقاً): قراءة عامة (null = أوفلاين/فشل/الـSQL لسه ما اتشغّلش → المستدعي يرجع للكاش). serverNow: ملّي ثانية أو null.
// (v9.502) read_minutes عمود إضافي: لو السيرفر لسه ما فيهوش العمود (400) نرجع للطلب القديم بدونه، فالمواعيد ما تضيعش أبداً.
export async function accessSyncTimes(){
  const base='/rest/v1/chapter_access?select=book_id,chapter_num,opens_at,closes_at,updated_at', ord='&order=book_id,chapter_num';
  const r=await pub(base+',read_minutes'+ord);
  if(r!==null) return r;
  return pub(base+ord);
}
export const accessList=accessSyncTimes; // اسم v9.21 (توافق)
// v9.22: بصمات الأكواد (SHA-256 + salt) فقط؛ الكود الخام ما بيطلعش من chapter_codes. null = أوفلاين/فشل/الـSQL لسه ما اتشغّلش.
export const accessSyncCodes=()=>pub('/rest/v1/chapter_code_hashes?select=book_id,chapter_num,salt,hash,updated_at&order=book_id,chapter_num');
export async function serverNow(){
  if(!enabled()||offline()) return null;
  const c=new AbortController(), t=setTimeout(()=>c.abort(),6000);
  try{ const r=await fetch(BASE+'/rest/v1/rpc/server_now',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json'},body:'{}',signal:c.signal});
    if(!r.ok) return null; const s=Date.parse(await r.json()); return Number.isFinite(s)?s:null; }
  catch(e){ return null; } finally{ clearTimeout(t); }
}
// يرجع: 'ok' | 'bad' | 'locked' (حدّ المحاولات) | 'offline' | 'unavailable'. بهوية المخدوم المجهولة.
export async function redeemCode(bookId,chapterNum,code){
  if(!enabled()) return 'unavailable'; if(offline()) return 'offline';
  try{ const r=await api('/rest/v1/rpc/redeem_chapter_code',{method:'POST',body:{p_book:bookId,p_chapter:chapterNum,p_code:code}});
    if(!r.ok) return 'unavailable'; const j=await r.json(); return ['ok','bad','locked'].includes(j)?j:'unavailable'; }
  catch(e){ return 'offline'; }
}

export function init(){
  if(!enabled()) return;
  A.setRemoteRestore(remoteRestore);
  db.get('staff').then(s=>{ if(s&&navigator.onLine) staffAuth(true).then(n=>{ if(!n) dispatchEvent(new Event('lawha:role')); else touchStaffSeen(30*60000); }).catch(()=>{}); }); // يتأكد أن الدور ما زال سارياً، وبعده يسجّل «آخر نشاط» (v9.514)
  addEventListener('online',()=>kick(500));
  addEventListener('lawha:queued',()=>kick(800));
  if(typeof document!=='undefined') document.addEventListener('visibilitychange',()=>{ if(!document.hidden){ kick(1500); touchStaffSeen(25*60000); } });   // v9.514: رجوع التطبيق ظاهر بعد ≥٢٥ دقيقة
  setInterval(()=>kick(0),120000);
  kick(2500);
  bootRevive();   // (v9.498)
}

// ===== (v9.497) حالة ربط الجهاز بحساب المخدوم — قراءة فقط =====
// بنفس أسلوب accountArchived: المخدوم بيقرا صف حسابه بس (profiles_select_own بتشترط auth_uid=auth.uid()).
// يعني: الصف ظاهر = الجهاز هو المالك الحالي (true)، والصف مش ظاهر = الجهاز مش مربوط (false).
// null = ما نعرفش (مش مخدوم، المزامنة مقفولة، مفيش نت، خطأ، أو الحساب لسه ما اترفعش للسيرفر) ← ما نحكمش في أي حالة منهم.
// لا كتابة ولا claim ولا أي تغيير في الطابور أو الجلسة.
import {APP_VERSION as APPV} from './version.js';   // (v9.497) بدل build:'v9.486' الثابت في diagResult
export async function linkStatus(){
  try{
    if(!enabled()||offline()||(await A.getRole())!=='student') return null;
    const p=await A.activeProfile(); if(!p||!p.id||!p.synced) return null;
    const r=await api(`/rest/v1/profiles?id=eq.${encodeURIComponent(p.id)}&select=id&limit=1`);
    if(!r.ok) return null;
    const rows=await r.json(); return Array.isArray(rows)?rows.length>0:null;
  }catch(e){ return null; }
}

// ===== (v9.498) إعادة الربط الصامت + إحياء المهام الميتة + «محتاج كود» =====
// كل الدوال دي try/catch: أي فشل بيرجع «ما نعرفش» ومش بيوقّف المزامنة الأساسية.
const RELINK_COOLDOWN=10*60*1000, MAX_REVIVE=3;
// true = السيرفر ربط الجهاز | false = السيرفر رفض (كود/حذف/قفل) | null = ما نعرفش (خطأ HTTP)
async function claimOne(p){
  const r=await api('/rest/v1/rpc/claim_profile',{method:'POST',body:{p_id:p.id,p_code:p.code}});
  if(!r.ok) return null;
  try{ return (await r.json())===true; }catch(e){ return null; }
}
// مهمة فشلت بـ42501: نجرّب ربط صامت بالكود المحلي (مش لو متعلّم «محتاج كود»؛ وبعد أي فشل/خطأ مهلة ١٠ دقايق). نجح → true.
async function relink(j){
  try{
    const p=j&&j.profileId?await ACC.profileOf(j.profileId):null;
    if(!p||!p.synced||!p.code||ACC.needsCode(p.id)) return false;
    const tr=(await db.get('claimTry'))||{};
    if(tr[p.id]&&Date.now()-tr[p.id]<RELINK_COOLDOWN) return false;
    const v=await claimOne(p);
    if(v===true){ await ACC.setNeedsCode(p.id,false); await reviveDeadTasks(p.id); return true; }
    tr[p.id]=Date.now(); await db.set('claimTry',tr);   // المهلة بعد الفشل/الخطأ بس (النجاح مش بيتعدّ في قفل ٥ محاولات، فسحب الأجهزة المتبادل بيتصلّح كل مرة)
    if(v===false) await ACC.setNeedsCode(p.id,true);   // الكود المحلي مش مقبول: البانر
    return false;
  }catch(e){ return false; }
}
// مهمة نجحت = الربط سليم: نشيل «محتاج كود» لو كانت متعلّمة
async function healed(j){ try{ if(j&&j.profileId&&ACC.needsCode(j.profileId)) await ACC.setNeedsCode(j.profileId,false); }catch(e){} }
// المهام اللي ماتت/فشلت بـ42501 ترجع للطابور (dead=false, tries=0). حد أقصى ٣ مرات لكل مهمة (إلا opts.force). بتتخطى حساب «محتاج كود» (هتفشل تاني). بترجّع العدد.
export async function reviveDeadTasks(pid,opts){   // (v9.499) opts.force: زر «إرسال النتيجة» (المخدوم بيطلب صراحةً) ← بدون حد الإحياء
  try{
    let n=0;
    for(const j of await db.pending()){
      if(pid&&j.profileId!==pid) continue;
      // (v9.500) الإحياء العادي: مهام 42501 بس (كل الأنواع، منها session.create). وضع force (المخدوم داس «إرسال»): أي مهمة ميتة/فاشلة للحساب، أياً كان سببها (المهام idempotent وبتموت تاني بعد ٦ محاولات لو لسه فاشلة)
      if(!(opts&&opts.force)&&!String(j.lastErr||'').includes('42501')) continue;
      if(!(j.dead||j.tries>0)) continue;
      if(!(opts&&opts.force)&&(j.revived||0)>=MAX_REVIVE) continue;
      if(j.profileId&&ACC.needsCode(j.profileId)) continue;
      j.dead=false; j.tries=0; j.revived=(j.revived||0)+1; delete j.lastErr;
      await db.putJob(j); n++;
    }
    if(n) kick(300);
    return n;
  }catch(e){ return 0; }
}
// auth.restore بينادي ده لما المخدوم يدخل كوده (عندي كود / البانر): ربط إجباري من السيرفر. true/false/null.
export async function claimForRestore(p){
  try{
    if(!enabled()||offline()||!p||!p.synced||!p.code) return null;
    const v=await claimOne(p);
    if(v===true){ await ACC.setNeedsCode(p.id,false); await reviveDeadTasks(p.id); kick(300); }
    else if(v===false){ await ACC.setNeedsCode(p.id,true); }
    return v;
  }catch(e){ return null; }
}
if(typeof A.setClaimHook==='function') A.setClaimHook(claimForRestore);
if(typeof A.setDupHook==='function') A.setDupHook({gate:dupGate,consume:dupConsume});
// عند فتح التطبيق (بيتنادى من init() تحت): نحيي مهام 42501 (لو مفيش «محتاج كود») والجولة اللي بعدها (فيها ensureClaim) بتشتغل لوحدها
function bootRevive(){ try{ setTimeout(()=>{ reviveDeadTasks().catch(()=>{}); },3000); }catch(e){} }

// ===== (v9.499) حالة الطابور — قراءة فقط (للرسالة وتفاصيل الرفع) =====
export async function queueInfo(){
  try{ return (await db.pending()).map(j=>({type:j.type,attemptId:j.attemptId||null,profileId:j.profileId||null,pid:String(j.profileId||'').slice(-4),dead:!!j.dead,tries:j.tries||0,err:String(j.lastErr||''),revived:j.revived||0})); }
  catch(e){ return []; }
}
// (v9.567) توكن جلسة المخدوم لقراءة تقدم «مهامي» — إضافة فقط
export async function studentToken(){
  try{ if(!(await db.get('sbAuth'))) return null; return (await token()).access; }
  catch(e){ return null; }
}
