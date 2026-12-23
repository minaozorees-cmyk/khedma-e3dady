// (v9.554) كارت المخدوم في «نتائج مباشرة» — للمالك فقط. قراءة بس، بدون SQL جديد.
import * as SY from './sync.js';
import {requiredChapters,isOpened} from './progress.js';
import {unitKey} from './live-roster.js';
import {normName} from './auth.js';
import {esc} from './consts.js';
import {waLink,telLink,gWa,gTel} from './sapi.js';
import {codeMsg,shareText} from '../modules/books/codes.js';

const WEEK=7*864e5;
// حسابين بنفس الاسم والصف = مخدوم واحد؛ الإصحاح المكرر ← أقدم أول محاولة
export function cardModel({name,grade,rows=[],access=[],chapters={},bookId,now=Date.now()}){
  const key=unitKey(name,grade), first={};
  for(const r of rows){
    if(unitKey(r.name,r.grade)!==key||r.book_id!==bookId) continue;
    const p=first[r.chapter_num];
    if(!p||r.first_attempted_at<p.first_attempted_at) first[r.chapter_num]=r;
  }
  const req=(t)=>requiredChapters(bookId,{access,results:rows,bookChapters:chapters,now:t}).nums;
  const pct=(t)=>{ const n=req(t); return n.length?Math.round(n.filter((c)=>first[c]&&Date.parse(first[c].first_attempted_at)<=t).length*100/n.length):null; };
  const all=[...new Set([...(chapters[bookId]||[]),...req(now),...Object.keys(first).map(Number)])].sort((a,b)=>a-b);
  const tiles=all.map((n)=>({n,r:first[n]||null,state:first[n]?'ok':isOpened(access,bookId,n,now)?'miss':'lock'}));
  const got=Object.values(first), open=req(now);
  const sum=(f)=>got.reduce((a,r)=>a+(Number(r[f])||0),0);
  return {tiles,open:open.length,done:open.filter((c)=>first[c]).length,pct:pct(now),prev:pct(now-WEEK),
    score:sum('first_score'),total:sum('first_total'),sec:sum('first_duration_sec'),last:got.map((r)=>r.first_attempted_at).sort().pop()||''};
}

const CSS='#lc{position:fixed;inset:0;z-index:9000;background:rgba(0,0,0,.6);display:flex;align-items:flex-end;justify-content:center}#lc .bx{background:var(--bg2,#161b22);color:var(--text,#eee);width:100%;max-width:560px;max-height:92%;overflow:auto;border-radius:18px 18px 0 0;padding:14px 14px calc(14px + env(safe-area-inset-bottom));text-align:center}#lc button,#lc a{font:700 .85rem Cairo,sans-serif;min-height:44px;padding:0 12px;border-radius:10px;border:1px solid var(--border,#444);background:var(--bg3,#222);color:var(--text,#eee);display:inline-flex;align-items:center;justify-content:center;text-decoration:none}#lc .row{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin:8px 0}#lc .on{background:var(--gold,#e8c468);color:#111}#lc .ring{width:110px;height:110px;margin:8px auto;border-radius:50%;background:conic-gradient(var(--c) calc(var(--p)*1%),var(--bg3,#333) 0);display:grid;place-items:center}#lc .ring b{width:88px;height:88px;border-radius:50%;background:var(--bg2,#161b22);display:grid;place-items:center;font-size:1.5rem}#lc h3{margin:8px 0 0}#lc p{margin:8px 0;line-height:1.9}#lc .sec{background:var(--bg3,#1c1f26);border:1px solid var(--border,#333);border-radius:16px;padding:10px;margin:12px 0}#lc .g{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}#lc .t{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;aspect-ratio:1/1.1;border:1.5px solid var(--border,#444);border-radius:14px;background:var(--bg2,#161b22)}#lc .t b{font-size:1.25rem;line-height:1}#lc .t span{font-size:.72rem;font-weight:700;line-height:1;padding:4px 6px;border-radius:999px;background:rgba(127,127,127,.18)}#lc .ok{border-color:#2db84b;background:linear-gradient(160deg,rgba(45,184,75,.28),rgba(45,184,75,.08))}#lc .miss{border-color:#f2a03c;background:linear-gradient(160deg,rgba(242,160,60,.26),rgba(242,160,60,.07))}#lc .lock{opacity:.45;border-style:dashed}#lc .key{display:flex;justify-content:center;flex-wrap:wrap;gap:12px;font-size:.75rem;margin-top:10px}#lc button.t{padding:0;cursor:pointer}';

// (v9.563) رسالة كود الفتح لمربع «فايت». لازم الإرسال يحصل مباشرة من الضغطة (بدون await) عشان المتصفح ما يمنعش فتح واتساب.
export function codeSend({codes,bookId,num,title,phone}){
  if(!codes) return {err:'الأكواد لسه ما اتحمّلتش أو محتاجة اتصال. جرّب تاني أو افتح الكارت من جديد.'};
  const c=codes.find((x)=>x.book_id===bookId&&Number(x.chapter_num)===num);
  if(!c?.code) return {err:'الإصحاح ده ملوش كود. ولّده من «مواعيد الإصحاحات» الأول.'};
  const text=codeMsg(title,num,c.code);
  return {text,url:phone?waLink(phone,text):''};
}

let token=0;
async function open(name,grade,pid){
  const my=++token;
  document.getElementById('lc')?.remove();
  const el=document.createElement('div'); el.id='lc'; el.dir='rtl';
  el.innerHTML='<style>'+CSS+'</style><div class="bx" role="dialog" aria-modal="true">جارٍ التحميل…</div>';
  document.body.appendChild(el);
  const box=el.querySelector('.bx');
  let close=()=>{ token++; el.remove(); };
  el.onclick=(e)=>{ if(e.target===el) close(); };
  try{
    const [res,ex,lib]=await Promise.all([SY.resultsFirst({refresh:false}),SY.boardExtras({refresh:false}),
      import('./books.js').then((m)=>m.loadAll()).catch(()=>null)]);
    const chapters={},titles={};
    for(const b of lib?.books||[]){ chapters[b.id]=(b.chapters||[]).map((c)=>c.chapterNum); titles[b.id]=b.title; }
    const key=unitKey(name,grade), rows=res.rows||[], access=ex.access||[];
    const mine=rows.filter((r)=>unitKey(r.name,r.grade)===key);
    for(const r of rows) titles[r.book_id]??=r.title;
    const active=Object.keys(chapters);
    const books=[...new Set([...active,...mine.map((r)=>r.book_id)])].filter((id)=>!active.length||active.includes(id))
      .filter((id)=>requiredChapters(id,{access,results:rows,bookChapters:chapters}).nums.length||mine.some((r)=>r.book_id===id));
    const ids=new Set([pid,...mine.map((r)=>r.profile_id),...(ex.roster||[]).filter((p)=>unitKey(p.name,p.grade)===key).map((p)=>p.id)].filter(Boolean).map(String));
    const latest=[...mine].sort((a,b)=>b.first_attempted_at.localeCompare(a.first_attempted_at))[0];
    let sel=document.getElementById('liveBook')?.value||latest?.book_id||books[0];
    let phones='<span>جارٍ تحميل الأرقام…</span>', coupons='…', codes=null, phone=null, note='';
    const paint=()=>{
      const m=cardModel({name,grade,rows,access,chapters,bookId:sel});
      const count=(k)=>m.tiles.filter((t)=>t.state===k).length;
      const p=m.pct??0, c=p>=80?'#2db84b':p>=60?'#e8c468':p>=40?'#f2a03c':'#f27c8d';
      const d=m.pct!=null&&m.prev!=null?m.pct-m.prev:null;
      const send=[...document.querySelectorAll('#panel-live .wa-send')].find((b)=>ids.has(String(b.dataset.id)));
      box.innerHTML='<button data-x>✕ إغلاق</button><h3>'+esc(name)+'</h3><div>'+esc(grade)+'</div>'+
        '<div class="ring" style="--p:'+p+';--c:'+c+'"><b>'+(m.pct==null?'—':p+'%')+'</b></div>'+
        '<div>حلّ '+m.done+' من '+m.open+' إصحاح مفتوح'+(d==null?'':' · '+(d>0?'⬆️ +'+d+'%':d<0?'⬇️ '+d+'%':'➖ ثابت')+' عن الأسبوع اللي فات (تقريبي)')+'</div>'+
        '<div class="row">'+books.map((id)=>'<button data-b="'+esc(id)+'" class="'+(id===sel?'on':'')+'">'+esc(titles[id]||id)+'</button>').join('')+'</div>'+
        '<div class="sec"><div class="g">'+m.tiles.map((t)=>{ const tag=t.state==='miss'?'button':'div'; return '<'+tag+(tag==='button'?' type="button" data-code="'+t.n+'" aria-label="إرسال كود فتح إصحاح '+t.n+'"':'')+' class="t '+t.state+'"><b>'+t.n+'</b><span dir="ltr">'+(t.r?t.r.first_score+'/'+t.r.first_total:t.state==='miss'?'⚠️':'🔒')+'</span></'+tag+'>'; }).join('')+'</div><div class="key"><span>✅ محلول '+count('ok')+'</span><span>⚠️ فايت '+count('miss')+'</span><span>🔒 مقفول '+count('lock')+'</span></div>'+(count('miss')?'<p><small>اضغط على مربع ⚠️ لإرسال كود الفتح للمخدوم</small></p>':'')+(note?'<p role="status">'+esc(note)+'</p>':'')+'</div>'+
        '<p>⭐ '+m.score+' من '+m.total+(m.sec?' · ⏱ '+Math.floor(m.sec/60)+'د '+m.sec%60+'ث':'')+(m.last?' · آخر امتحان '+new Date(m.last).toLocaleDateString('ar-EG'):'')+'</p>'+
        '<p>🎟️ الكوبونات: '+coupons+'</p><div class="row">'+phones+(send?'<button data-send>📲 إرسال النتيجة</button>':'')+'</div>'+
        (res.fromCache?'<small>النتايج من آخر نسخة محفوظة</small>':'');
      box.querySelector('[data-x]').onclick=close;
      box.querySelectorAll('[data-b]').forEach((b)=>{ b.onclick=()=>{ sel=b.dataset.b; note=''; paint(); }; });
      box.querySelectorAll('[data-code]').forEach((b)=>{ b.onclick=()=>{
        if(phone===null){ note='جارٍ تحميل رقم المخدوم، اضغط تاني بعد لحظة.'; paint(); return; }
        const x=codeSend({codes,bookId:sel,num:Number(b.dataset.code),title:titles[sel]||sel,phone});
        note=x.err||'';
        if(x.url) window.open(x.url,'_blank','noopener');
        else if(x.text) shareText(x.text);
        paint();
      }; });
      const s=box.querySelector('[data-send]'); if(s) s.onclick=()=>{ close(); send.click(); };
    };
    paint();
    const json=async(path,opts)=>{ const r=await SY.staffApi(path,opts); if(!r.ok) throw 0; return r.json(); };
    const later=()=>{ if(my===token) paint(); };
    json('/rest/v1/followup_staff?select=id,phone,guardian_phone&id=in.('+[...ids].map(encodeURIComponent).join(',')+')').then((list)=>{
      const ph=list.find((x)=>x.phone)?.phone, gp=list.find((x)=>x.guardian_phone)?.guardian_phone;
      phone=ph||'';
      const a=(href,label)=>href?'<a href="'+esc(href)+'" target="_blank" rel="noopener">'+label+'</a>':'';
      phones=a(ph&&telLink(ph),'📞 اتصال')+a(ph&&waLink(ph,''),'💬 واتساب')+a(gp&&gTel(gp),'📞 ولي الأمر')+a(gp&&gWa(gp,''),'👪 واتساب ولي الأمر')||'<span>لا يوجد رقم مسجّل</span>';
    }).catch(()=>{ phones='<span>الأرقام تحتاج اتصال</span>'; phone=''; }).then(later);
    json('/rest/v1/chapter_codes?select=book_id,chapter_num,code').then((list)=>{ codes=list; }).catch(()=>{}).then(later);
    json('/rest/v1/rpc/coupon_balances',{method:'POST',body:{}}).then((j)=>{
      const x=(j.rows||[]).find((r)=>r.key===normName(name));
      coupons='<b>'+Number(x?.balance||0)+'</b>'+(x?.grades_n>1?'<br>⚠️ الرصيد مجمّع لأكتر من صف':'')+(j.start?'':' (تقديري)');
    }).catch(()=>{ coupons='يحتاج اتصال'; }).then(later);
  }catch(e){ box.textContent='تعذّر فتح الكارت'; setTimeout(close,2000); }
}

export function init(){
  const panel=document.getElementById('panel-live'); if(!panel) return;
  panel.addEventListener('click',(e)=>{
    if(window.__staffRole!=='owner'||e.target.closest('.wa-send,button,a,input,select')) return;
    const cell=e.target.closest('td.ab-c-nm'), hit=e.target.closest('[data-pid]');
    if(cell){ open(cell.querySelector('b').textContent,cell.querySelector('small').textContent); return; }
    if(!hit) return;
    const pid=hit.dataset.pid;
    Promise.all([SY.resultsFirst({refresh:false}),SY.boardExtras({refresh:false})]).then(([r,x])=>{
      const p=(r.rows||[]).find((y)=>String(y.profile_id)===pid)||(x.roster||[]).find((y)=>String(y.id)===pid);
      if(p) open(p.name,p.grade,pid);
    });
  });
}
