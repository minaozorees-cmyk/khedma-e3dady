// (v9.523) «حسابي» للمخدوم: الثلاثة الأوائل في السفر الجاري + كارت «تقدمي». دوال نقية: مفيش DOM ولا شبكة ولا تخزين.
// الشبكة والكاش في modules/me/top3.js. الترتيب نفسه بيتحسب على السيرفر (RPC top3_for_books) ومنه ما بيرجعش وقت الحل أبداً.

// نفس تطبيع الاسم في السيرفر (norm_name): شيل التشكيل والتطويل، أإآ→ا، ى→ي، ة→ه، ومسافات مفردة.
export const norm=(s)=>String(s==null?'':s).normalize('NFKC').replace(/[\u064B-\u0652\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/\s+/g,' ').trim().toLowerCase();
export const keyOf=(name,grade)=>norm(name)+'|'+norm(grade);

// الأسفار «الجارية» = نفس قاعدة قسم «الأسفار الجارية» في المسابقة: ظاهر للمخدوم (visibleBooks) ومش منتهي (bookEnded).
// books = ملفات الأسفار ({id,title,chapters:[{chapterNum}]})، AC = js/access.js، LG = js/chmap-logic.js، now = AC.now()
export function currentBooks(books,AC,LG,now){
  const ab=adapt(books,AC);
  const vis=new Set(LG.visibleBooks(ab,now).map((x)=>x.id));
  return ab.filter((b)=>vis.has(b.id)&&!LG.bookEnded(b)).map((b)=>({
    id:b.id,title:b.title,n:b.chapters.length,
    opened:b.chapters.filter((c)=>LG.chKind(c)!=='locked').length   // اللي اتفتح لحد دلوقتي (مفتوح/محلول/انتهى): مقام «ملتزم»
  }));
}

// (v9.556) مفيش سفر جاري: آخر سفر انتهى (الأحدث قفلاً، ولو من غير ميعاد قفل ← آخر حل للمخدوم)
export function lastEnded(books,AC,LG,stats=[]){
  const at=(b)=>Math.max(0,...b.chapters.map((c)=>c.lock&&c.lock.why==='after'&&Number.isFinite(c.lock.at)?c.lock.at:0))||(stats.find((s)=>s.id===b.id)||{}).lastAt||0;
  const b=adapt(books,AC).filter((x)=>LG.bookEnded(x)).sort((x,y)=>at(y)-at(x))[0];
  return b?{id:b.id,title:b.title,n:b.chapters.length,opened:b.chapters.length}:null;
}

// (v9.546.1) السفر بشكل LG (قفل/محلول) من ملف السفر
export function adapt(books,AC){
  return (Array.isArray(books)?books:[]).filter((b)=>b&&Array.isArray(b.chapters)&&b.chapters.length).map((b)=>({
    id:b.id,title:b.title,
    chapters:b.chapters.map((c)=>({num:c.chapterNum,lock:AC.lock(b.id,c.chapterNum),solved:AC.isSolved(b.id,c.chapterNum),closes:null}))
  }));
}

// (v9.546.1) «كل أسفاري»: كل سفر فيه محاولة (أول محاولة لكل إصحاح)، الأحدث حلاً الأول
export function bookStats(books,attempts){
  const out=[];
  for(const b of Array.isArray(books)?books:[]){
    if(!b||!Array.isArray(b.chapters)||!b.chapters.length) continue;
    const nums=new Set(b.chapters.map((c)=>c.chapterNum)), first={};
    let lastAt=0;
    for(const a of Array.isArray(attempts)?attempts:[]){
      if(!a||a.bookId!==b.id||!nums.has(a.chapterNum)) continue;
      const p=first[a.chapterNum]; if(!p||a.at<p.at) first[a.chapterNum]=a;
      if(a.at>lastAt) lastAt=a.at;
    }
    const xs=Object.values(first); if(!xs.length) continue;
    const n=nums.size, done=xs.length;
    out.push({id:b.id,title:b.title,n,done,pc:Math.min(100,Math.round(done*100/n)),
      sc:xs.reduce((t,a)=>t+a.score,0),tt:xs.reduce((t,a)=>t+a.total,0),lastAt});
  }
  return out.sort((x,y)=>y.lastAt-x.lastAt);
}

export function allBooksHtml(stats,open,esc=(x)=>x){
  if(!stats.length) return '';
  return '<button type="button" class="me-pill" data-t3all aria-expanded="'+!!open+'">كل أسفاري '+(open?'▴':'▾')+'</button>'+
    (open?'<ul class="t3-all">'+stats.map((s)=>'<li><b>'+esc(s.title)+'</b><span>📖 حليت '+s.done+' من '+s.n+' إصحاح ('+s.pc+'%)</span><span>⭐ درجتك '+s.sc+' من '+s.tt+'</span></li>').join('')+'</ul>':'');
}

// (v9.546.1) الكارت لما مفيش سفر جاري: آخر سفر + الميعاد الجاي (next = نص جاهز أو '')
export function idleHtml({last,next='',esc=(x)=>x}){
  const soon='<p class="hint">'+(next?esc(next):'استنى السفر الجاي ✨')+'</p>';
  if(!last) return '<p class="hint">مفيش سفر جاري دلوقتي.</p>'+(next?soon:'')+'<button type="button" class="me-pill" data-go="books">افتح المسابقة</button>';
  const full=last.done>=last.n;
  return '<div class="me-pr"><div class="me-circ" style="--p:'+last.pc+'"><b>'+last.pc+'%</b></div><span>'+
    (full?'🏆 أكملت سفر':'📖 آخر سفر')+'<br>'+esc(last.title)+'</span></div>'+
    '<div class="t3-deg">درجتك الإجمالية: <b>'+last.sc+' من '+last.tt+'</b></div>'+soon;
}

const medal=['👑','🥈','🥉'], rankAr=['الأول','الثاني','الثالث'];
const pctOf=(s,t)=>t>0?Math.round(s*100/t):0;

// صفوف السيرفر: [{pos,name,grade,score,total,done}] → كروت الثلاثة الأوائل (بنية لوحة المالك: الدايرة يمين والتفاصيل شمال)
export function podiumHtml(rows,{opened=0,meKey='',esc=(x)=>x}={}){
  const rs=(Array.isArray(rows)?rows:[]).filter((r)=>r&&r.pos>=1&&r.pos<=3).sort((a,b)=>a.pos-b.pos).slice(0,3);
  return rs.map((r)=>{
    const i=r.pos-1, me=!!meKey&&keyOf(r.name,r.grade)===meKey;
    const full=opened>0&&r.done>=opened;
    const cm=full?'<div class="t3-cm t3-full">⭐ ملتزم</div>':`<div class="t3-cm">📖 ${r.done}${opened>0?'/'+opened:''}</div>`;
    return `<div class="t3-card t3-r${i+1}${me?' t3-me':''}"><div class="t3-circ"><small>${rankAr[i]}</small><b class="t3-nm">${esc(r.name)}</b><b class="t3-sc" dir="ltr">${r.score}/${r.total}</b></div>`+
      `<div class="t3-inf"><div class="t3-md">${medal[i]}</div><div class="t3-gr">${esc(r.grade)}</div>${cm}<div class="t3-pc">${pctOf(r.score,r.total)}%</div></div></div>`;
  }).join('');
}

// ترتيب المخدوم نفسه (0..2) لو هو من الثلاثة، وإلا -1
export function myRank(rows,meKey){
  if(!meKey||!Array.isArray(rows)) return -1;
  const r=rows.find((x)=>x&&x.pos>=1&&x.pos<=3&&keyOf(x.name,x.grade)===meKey);
  return r?r.pos-1:-1;
}

// كارت «تقدمي»: items = {رقم الإصحاح:{score,total}} (أول محاولة لكل إصحاح)، n = عدد إصحاحات السفر، rank = من myRank
export function progressHtml({name,title,n,items,rank=-1,esc=(x)=>x}){
  const keys=Object.keys(items||{}).map(Number).filter((k)=>k>=1&&k<=n&&items[k]);
  const done=keys.length, p=n>0?Math.min(100,Math.round(done*100/n)):0;
  const sc=keys.reduce((a,k)=>a+items[k].score,0), tt=keys.reduce((a,k)=>a+items[k].total,0);
  let tiles=''; for(let i=1;i<=n;i++){ const x=items&&items[i]; tiles+=x?`<div class="t3-t t3-ok"><b>${i}</b><span dir="ltr">${x.score}/${x.total}</span></div>`:`<div class="t3-t"><b>${i}</b><span>—</span></div>`; }
  return `<div class="t3-ph"><span class="t3-mdl">${rank>=0?['🥇','🥈','🥉'][rank]:''}</span><span class="t3-pill" dir="ltr">${sc} / ${tt}</span></div>`+
    `<div class="t3-who">${esc(name)}</div><div class="t3-bk">${esc(title)}</div>`+
    `<div class="t3-bar"><i style="width:${p}%"></i></div><div class="t3-cnt">تم إنجاز ${done} من ${n} إصحاحًا (${p}%)</div>`+
    `<div class="t3-h">تفاصيل درجات الـ ${n} إصحاحًا</div><div class="t3-grid">${tiles}</div>`;
}

// شرائح التبديل لو فيه أكتر من سفر جاري
export const chipsHtml=(cur,sel,esc=(x)=>x)=>cur.length<2?'':'<div class="t3-chips">'+cur.map((b,i)=>`<button type="button" class="t3-chip${i===sel?' on':''}" data-t3b="${i}">${esc(b.title)}</button>`).join('')+'</div>';
