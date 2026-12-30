// v9.586: ربط لعبة «رحلة الكنوز» بالسيرفر. من غير تسجيل مجهول أو تجديد توكن هنا: التجديد من sync.js عن طريق linkStatus().
export const KNOWN=['not_your_profile','ambiguous_name','not_open','exam_ended','not_started','stale_question'];
const err=(code)=>Object.assign(new Error(code),{code});
export function createClient({pid,base,key,auth,refresh,claim,fetch:f}){
  async function rpc(name,args,retried){
    let a=await auth();
    if(!a||a.exp-60<Date.now()/1000){ await refresh(); a=await auth(); }
    if(!a) throw err('offline');
    let r; try{ r=await f(`${base}/rest/v1/rpc/${name}`,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+a.access,'Content-Type':'application/json'},body:JSON.stringify(args)}); }catch(e){ throw err('offline'); }
    if(r.ok) return r.json();
    let j={}; try{ j=await r.json(); }catch(e){}
    if(KNOWN.includes(j.message)&&j.message!=='not_your_profile') throw err(j.message);
    if(!retried&&r.status===401){ await refresh(); return rpc(name,args,true); }
    if(!retried&&j.code==='42501'){ await claim(); return rpc(name,args,true); }
    throw err(j.code==='42501'?'not_your_profile':'offline');
  }
  const p={p_profile:pid};
  return {pid,state:()=>rpc('treasure_state',p),start:()=>rpc('treasure_start',p),question:()=>rpc('treasure_question',p),
    answer:(idx,choice)=>rpc('treasure_answer',{...p,p_idx:idx,p_choice:choice})};
}
// «تجربة اللعبة» للمالك: أسئلة من owner_treasure_preview والتصحيح محلي، من غير أي تسجيل.
export function createPreview(list,rand=Math.random){
  let idx=0,score=0,correct=0,cur=null;
  const tier=()=>[100,75,50,25,10].find(t=>score>=t)||0;
  const state=async()=>({state:'open',exam:'preview',idx,left:null,score,verses:[]});
  return {pid:'preview',preview:true,state,start:state,
    async question(){
      if(idx>=list.length) return {done:true,score,tier:tier(),correct};
      const q=list[idx], order=q.opts.map((_,i)=>i).sort(()=>rand()-.5); cur={q,order};
      return {done:false,idx,score,left:30,q:q.q,opts:order.map(i=>q.opts[i])};
    },
    async answer(i,choice){
      const ok=choice!=null&&cur.order[choice]===cur.q.ans;
      if(ok){ correct++; score+=Math.floor(idx/10)%2?3:2; }
      idx++; return {correct:ok,score,tier:tier(),done:idx>=list.length};
    }};
}
export async function connect(search=''){
  const [db,A,ACC,SY,C]=await Promise.all(['./db.js','./auth.js','./accounts.js','./sync.js','./config.js'].map(m=>import(m)));
  await ACC.init();
  const role=await A.getRole();
  if(role!=='student'){
    if(role!=='owner'||!/[?&]preview=1/.test(search)) throw err('students_only');
    const r=await SY.staffApi('/rest/v1/rpc/owner_treasure_preview',{method:'POST',body:{}}).catch(()=>null);
    if(!r||!r.ok) throw err('offline');
    const list=await r.json(); if(!list.length) throw err('no_questions');
    return {...createPreview(list),name:'المالك (تجربة)'};
  }
  const p=await A.activeProfile(); if(!p) throw err('no_account');
  if(navigator.onLine===false) throw err('offline');
  if((await SY.linkStatus())!==true) await SY.run();
  const c=createClient({pid:p.id,base:C.SUPABASE_URL,key:C.SUPABASE_ANON_KEY,auth:()=>db.get('sbAuth'),refresh:()=>SY.linkStatus(),claim:()=>SY.run(),fetch:(...a)=>fetch(...a)});
  return {...c,name:p.name};
}
