// (v9.523) «حسابي» للمخدوم: 🏆 الثلاثة الأوائل في السفر الجاري + 📊 تقدمي. أي فشل = الكروت تختفي وباقي الصفحة شغّال.
// الرسم من الكاش المحلي فوراً (يشتغل أوفلاين)، وبعدين التحديث من السيرفر لو فيه نت. الأسماء والدرجات بس، من غير وقت الحل.
import * as SY from '../../js/sync.js';
import * as AC from '../../js/access.js';
import * as R from '../../js/results.js';
import * as db from '../../js/db.js';
import * as LG from '../../js/chmap-logic.js';
import {esc} from '../../js/consts.js';
import * as T from '../../js/top3-logic.js';
import * as G from '../../js/leaderboard-gender.js';   // (v9.533)

const KEY='top3';
// (v9.544) مفتاح الكاش = السفر + الصف، عشان لو الصف اتغيّر (ترقية/حساب تاني) ما تظهرش أسماء صف قديم

const readCache=async()=>{ try{ const c=await db.get(KEY); return c&&typeof c==='object'&&c.rows&&typeof c.rows==='object'?c:{at:0,rows:{}}; }catch(e){ return {at:0,rows:{}}; } };

const FAIL_HTML='<h3>📊 تقدمي في الأسفار</h3><p class="hint">تعذّر تحميل التقدم. افتح التطبيق وانت متصل بالنت.</p><button type="button" class="me-pill" data-go="books">افتح المسابقة</button>';
const WAIT_MS=4000;   // أقصى انتظار لتحديث المواعيد قبل ما نكمل

export async function mountTop3(box,{profile,books,attempts,pbox,failed=false}){
  if(!box||!profile) return;
  const hide=()=>{ box.innerHTML=''; box.style.display='none'; };
  if(failed){ if(pbox) pbox.innerHTML=FAIL_HTML; return hide(); }
  try{
    AC.setSolved(attempts);
    let cur=T.currentBooks(books,AC,LG,AC.now());
    const stats=T.bookStats(books,attempts);
    let allOpen=false;
    let prev=T.lastEnded(books,AC,LG,stats);   // (v9.556)
    const shown=()=>cur.length?cur:(prev?[prev]:[]);
    const meKey=T.keyOf(profile.name,profile.grade);
    const gk=T.norm(profile.grade), rk=(b)=>b.id+'|'+gk;
    let sel=0, cache=await readCache(), live=null;   // live = آخر رد من السيرفر في الجلسة دي (null = لسه/تعذّر)
    const rowsFor=(b)=>live&&Array.isArray(live[rk(b)])?live[rk(b)]:(Array.isArray(cache.rows[rk(b)])?cache.rows[rk(b)]:null);
    let open=false, genders=await G.cached();
    const avatars=(rows)=>{ if(rows&&box.querySelectorAll) for(const r of rows){   // (v9.533) أفاتار حسب النوع
      const g=genders[T.keyOf(r.name,r.grade)], c=g&&box.querySelectorAll('.t3-r'+r.pos)[0];
      if(c) c.classList.add(g==='بنت'?'t3-girl':'t3-boy');
    } };
    const paintIdle=()=>{
      hide();
      const rows=prev&&rowsFor(prev);   // (v9.556) أوائل آخر سفر لحد ما الجديد يفتح
      if(rows&&rows.length){
        box.style.display='';
        box.innerHTML='<div class="t3-sec">🏆 أوائل آخر سفر — '+esc(prev.title)+'</div>'+T.podiumHtml(rows,{opened:prev.opened,meKey,esc});
        avatars(rows);
      }
      if(!pbox) return;
      const nx=LG.bannerLines(T.adapt(books,AC),AC.now())[0];
      pbox.classList.toggle('open',allOpen);
      pbox.innerHTML='<h3>📊 تقدمي في الأسفار</h3>'+T.idleHtml({last:stats[0],next:nx?LG.bannerText(nx,AC.now()):'',esc})+T.allBooksHtml(stats,allOpen,esc);
    };
    const paint=()=>{
      if(!cur.length) return paintIdle();
      const b=cur[sel]||cur[0], rows=rowsFor(b);
      const items={};   // أول محاولة لكل إصحاح من نتايج الجهاز (نفس مصدر «تقدم الامتحانات»)
      const book=books.find((x)=>x.id===b.id);
      for(const c of (book&&book.chapters)||[]){ const s=R.summary(attempts,b.id,c.chapterNum); if(s.first) items[c.chapterNum]={score:s.first.score,total:s.first.total}; }
      let pod='';
      if(rows&&rows.length) pod=T.podiumHtml(rows,{opened:b.opened,meKey,esc});
      else if(rows) pod='<div class="t3-empty">لسه محدش من «'+esc(profile.grade)+'» حلّ إصحاح في «'+esc(b.title)+'».<br>كن أول واحد يظهر هنا 🏆</div>';   // [] = السيرفر ردّ ومفيش نتايج
      // rows===null = مفيش كاش ولا رد (أوفلاين/الخدمة لسه ما اتجهّزتش): نخفي الثلاثة الأوائل بس ونسيب «تقدمي»
      box.style.display='';
      box.innerHTML=T.chipsHtml(cur,sel,esc)+
        (pod?'<div class="t3-sec">🏆 الثلاثة الأوائل — '+esc(b.title)+'</div>'+pod:'')+
        (pbox?'':'<div class="t3-sec">📊 تقدمي — '+esc(b.title)+'</div><div class="t3-prog">'+T.progressHtml({name:profile.name,title:b.title,n:b.n,items,rank:rows?T.myRank(rows,meKey):-1,esc})+'</div>');
      avatars(rows);
      if(pbox){   // (v9.532) دائرة السفر الجاري + شبكة الإصحاحات المطوية
        const n=b.n, done=Object.keys(items).filter((k)=>k>=1&&k<=n).length, pc=n?Math.min(100,Math.round(done*100/n)):0;
        pbox.classList.toggle('open',open);
        pbox.innerHTML='<h3>📊 تقدمي في الأسفار</h3><div class="me-pr"><div class="me-circ" style="--p:'+pc+'"><b>'+pc+'%</b></div><span>في<br>'+esc(b.title)+'</span></div>'+
          '<button type="button" class="me-pill" data-t3tg aria-expanded="'+open+'">'+(open?'إخفاء التفاصيل ▴':'تفاصيل التقدم ▾')+'</button>'+
          (open?'<div class="t3-prog">'+T.progressHtml({name:profile.name,title:b.title,n,items,rank:-1,esc})+'</div>':'')+
          T.allBooksHtml(stats,allOpen,esc);
      }
    };
    box.onclick=(e)=>{ const c=e.target.closest&&e.target.closest('[data-t3b]'); if(!c) return; const i=Number(c.dataset.t3b); if(Number.isInteger(i)&&i>=0&&i<cur.length&&i!==sel){ sel=i; paint(); } };
    if(pbox) pbox.onclick=(e)=>{ if(e.target.closest('[data-t3tg]')){ e.stopPropagation(); open=!open; paint(); } else if(e.target.closest('[data-t3all]')){ e.stopPropagation(); allOpen=!allOpen; paint(); } };
    paint();
    // (v9.546.1) أحدث مواعيد الفتح/القفل من السيرفر، وبعدها نعيد الحساب والرسم (أوفلاين: يفضل الكاش)
    let timer;
    const fresher=AC.refresh().then((ok)=>{ if(ok&&box.isConnected!==false){ cur=T.currentBooks(books,AC,LG,AC.now()); prev=T.lastEnded(books,AC,LG,stats); paint(); } }).catch(()=>{});
    await Promise.race([fresher,new Promise((r)=>{ timer=setTimeout(r,WAIT_MS); })]);
    clearTimeout(timer);
    if(!shown().length) return;
    const loadG=async()=>{ const g=await G.fetchGenders(shown().map((b)=>b.id),T.keyOf,profile.grade); if(g&&box.isConnected!==false){ genders=g; paint(); } };
    // تحديث من السيرفر في الخلفية (مرة واحدة لكل فتح للصفحة). الفشل بيسيب الكاش زي ما هو.
    if(typeof SY.top3Fetch==='function'){
      const fresh0=await SY.top3Fetch(shown().map((b)=>b.id),profile.grade).catch(()=>null);
      const fresh=fresh0&&typeof fresh0==='object'?Object.fromEntries(Object.entries(fresh0).map(([k,v])=>[k+'|'+gk,v])):fresh0;   // (v9.544) نفس مفتاح الكاش
      if(fresh===false&&box.isConnected!==false){   // الدالة اتشالت من السيرفر (رجوع/لسه ما اتشغّلتش): امسح الكاش القديم عشان أسماء قديمة ما تفضلش ظاهرة
        cache={at:0,rows:{}}; live=null; try{ await db.set(KEY,cache); }catch(e){}
        paint();
      } else if(fresh&&box.isConnected!==false){
        live=fresh; cache={at:Date.now(),rows:{...cache.rows,...fresh}};
        try{ await db.set(KEY,cache); }catch(e){}
        paint();
      }
      if(fresh!==false) await loadG();   // بعد top3Fetch عشان التوكن يكون متجدد
    }
  }catch(e){ hide(); if(pbox) pbox.innerHTML=FAIL_HTML; }
}
