// (v9.522) تسجيل أخطاء التطبيق للمالك (لوحة المالك ← السجل ← الأخطاء).
// ملف مستقل: بيتحمّل من index.html في <script type="module"> منفصل، فلو فشل ما بيأثّرش على التطبيق.
// بيبعت للدالة log_client_error (20261202_audit_activity.sql) بمفتاح anon، وبحدّ ٥ أخطاء مختلفة في كل فتحة، وبدون أي أرقام تليفون أو أكواد.
import {SUPABASE_URL as BASE,SUPABASE_ANON_KEY as KEY} from './config.js';
const MAX=5, UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOISE=/ResizeObserver loop|Script error|Failed to fetch|NetworkError|Load failed|AbortError|operation was aborted/i;   // ضوضاء متصفح/شبكة مش أخطاء تطبيق
const seen=new Set(); let sent=0;
async function ctx(){
  const o={version:'',profile:null,name:''};
  try{ o.version=(await import('./version.js')).APP_VERSION; }catch(e){}
  try{ const A=await import('./accounts.js'); const id=A.activeId(); if(id){ o.profile=id; const p=await A.profileOf(id); o.name=(p&&p.name)||''; } }catch(e){}
  return o;
}
export async function report(kind,message,stack){
  try{
    if(!BASE||!KEY||!navigator.onLine) return;
    message=String(message||'').slice(0,400); if(!message||NOISE.test(message)) return;
    const k=kind+'|'+message; if(seen.has(k)||sent>=MAX) return; seen.add(k); sent++;
    const c=await ctx();
    await fetch(BASE+'/rest/v1/rpc/log_client_error',{method:'POST',keepalive:true,headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json'},
      body:JSON.stringify({p_kind:kind,p_message:message,p_page:String(location.pathname+location.hash).slice(0,200),p_version:c.version,p_stack:String(stack||'').slice(0,1200),p_ua:String(navigator.userAgent||'').slice(0,200),p_profile:UUID.test(c.profile||'')?c.profile:null,p_name:c.name})});
  }catch(e){}
}
addEventListener('error',(e)=>{ const f=e.filename||''; if(f&&!f.startsWith(location.origin)) return; report('error',(e.message||'')+(f?' ('+f.replace(location.origin,'')+':'+(e.lineno||0)+')':''),e.error&&e.error.stack); });
addEventListener('unhandledrejection',(e)=>{ const r=e.reason; report('promise',(r&&r.message)||String(r),r&&r.stack); });
