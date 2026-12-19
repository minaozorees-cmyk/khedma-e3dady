// (v9.551) كوبونات المعرض الورقية — منطق نقي + بناء صفحات الطباعة (بلا DOM/سيرفر، قابل للاختبار بـNode).
// الحساب الفعلي (الخصم/الكود/الرقم التسلسلي) على السيرفر في paper_preview / paper_issue / paper_reprint؛ هنا الاستبعاد والتقسيم والتصميم.
export const SQ=100;            // قيمة المربع الافتراضية (نفس مضاعف الرحلة)
export const PER_ROW=10;        // مربعات في الصف
export const PER_COUPON=20;     // أقصى مربعات في الكوبون الواحد (صفين) — الزيادة بتتقسّم لكوبون تاني بنفس الكود
export const PER_PAGE=3;        // كوبونات في صفحة A4
export const EMERGENCY=10;      // كوبونات طوارئ فاضية (اختياري)
const int=(v)=>{ const x=Math.trunc(Number(v)); return Number.isFinite(x)?x:0; };
const esc=(s)=>String(s==null?'':s).replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=(n,w)=>String(n).padStart(w,'0');
export const num=(x)=>Number(x).toLocaleString('en-US');

// حرف الصف في الكود (لازم يطابق coupon_grade_letter في SQL)
export function gradeLetter(g){ const t=String(g||''); return t.startsWith('الأول')?'A':t.startsWith('الثاني')?'B':t.startsWith('الثالث')?'C':'X'; }
export const fmtCode=(letter,seq)=>`${letter}-${seq}`;
export const squareLabel=(seq,n)=>`${seq}-${pad(n,2)}`;

// المربعات: floor(الرصيد / القيمة)، والمطبوع = المربعات × القيمة، والباقي بيفضل في التطبيق
export function squaresOf(balance,sq=SQ){
  const b=int(balance), q=Math.max(1,int(sq)), squares=b>0?Math.floor(b/q):0;
  return {squares,value:squares*q,rest:b>0?b-squares*q:b};
}
// تقسيم المربعات على كوبونات (٢٠ كحد أقصى للكوبون): [{part,parts,from,to}]
export function splitParts(squares,per=PER_COUPON){
  const s=int(squares); if(s<=0) return [];
  const parts=Math.ceil(s/per), out=[];
  for(let i=1;i<=parts;i++) out.push({part:i,parts,from:(i-1)*per+1,to:Math.min(i*per,s)});
  return out;
}

// (v9.551.5) النوع: 'boys' | 'girls' | '' (غير محدد). نفس تعريف js/coupons.js
const BOY=/^(ولد|ذكر)$/, GIRL=/^(بنت|انثى|أنثى)$/;
export const genderOf=(g)=>{ const s=String(g==null?'':g).trim(); return BOY.test(s)?'boys':GIRL.test(s)?'girls':''; };
export const GENDER_FILTERS=['','boys','girls'];                 // الكل / ولد / بنت
export const normGenderFilter=(g)=>GENDER_FILTERS.includes(g)?g:'';
// يطابق الصف الفلتر؟ «الكل» بيشمل غير المحدد، وولد/بنت بيستبعدوه
export const matchGender=(r,f)=>!f||genderOf(r&&r.gender)===f;
export function genderCounts(rows){
  const c={all:0,boys:0,girls:0,unknown:0};
  for(const r of rows||[]){ c.all++; const g=genderOf(r&&r.gender); if(g==='boys') c.boys++; else if(g==='girls') c.girls++; else c.unknown++; }
  return c;
}

// (v9.551.6) الصف: '' (كل الصفوف) | اسم الصف الكامل. بيشتغل زي النوع: الكل بيشمل صف غير معروف، وصف معيّن بيستبعده
export const matchGrade=(r,g)=>!g||String(r&&r.grade||'')===g;
export const GRADE_SHORT={'الأول الإعدادي':'أولى','الثاني الإعدادي':'ثانية','الثالث الإعدادي':'ثالثة'};
export const gradeShort=(g)=>GRADE_SHORT[g]||g||'';
export const normGradeFilter=(g,grades)=>(grades||[]).includes(g)?g:'';
export function gradeCounts(rows,grades){
  const c={all:0,unknown:0,by:{}}; for(const g of grades||[]) c.by[g]=0;
  for(const r of rows||[]){ c.all++; const g=String(r&&r.grade||''); if(g in c.by) c.by[g]++; else c.unknown++; }
  return c;
}
// ملخص الفلاتر الفعّالة: «فلتر الصف: أولى · فلتر النوع: ولد» (فاضي لو مفيش فلتر)
export function filterLabel(grade,gender){
  const L=[]; if(grade) L.push('فلتر الصف: '+gradeShort(grade)); if(gender) L.push('فلتر النوع: '+(gender==='boys'?'ولد':'بنت'));
  return L.join(' · ');
}

// الاستبعاد
export const REASONS={zero:'رصيده صفر أو سالب',low:'أقل من مربع واحد',graduate:'خريج',dup_name:'اسم مكرر أو أكتر من صف — راجع',unknown:'مش موجود',tiny:'أقل من 10 كوبون (مش محتاج كوبون)',changed:'رصيده اتغيّر — راجع'};
export function eligibility(r,sq=SQ){
  if(!r) return {ok:false,reason:'unknown'};
  if(r.orphan) return {ok:false,reason:'unknown'};
  if(r.archived) return {ok:false,reason:'graduate'};
  if(int(r.grades_n)>1) return {ok:false,reason:'dup_name'};
  const b=int(r.balance);
  if(b<=0) return {ok:false,reason:'zero'};
  if(b<sq) return {ok:false,reason:'low'};
  return {ok:true,reason:''};
}
// يقسم صفوف الأرصدة: {eligible:[row+{squares,value,rest}], excluded:[{row,reason}]}
export function partition(rows,sq=SQ){
  const eligible=[], excluded=[];
  for(const r of rows||[]){
    const e=eligibility(r,sq);
    if(e.ok) eligible.push({...r,...squaresOf(r.balance,sq)}); else excluded.push({row:r,reason:e.reason});
  }
  return {eligible,excluded};
}
export function selTotals(rows){
  let students=0,squares=0,value=0,rest=0;
  for(const r of rows){ students++; squares+=r.squares; value+=r.value; rest+=r.rest; }
  return {students,squares,value,rest};
}

// ===== (v9.551.7) الكوبون الأحمر: الباقي (< 100) بعد الأبيض، بفئات 50/30/20/10 =====
// التنفيذ بدون SQL: نفس دوال السيرفر paper_preview/paper_issue بـ p_sq=10 (كل «مربع» عند السيرفر = 10 كوبون)،
// والعرض بيجمّع الوحدات دي في فئات. السيرفر بيخصم القيمة المطبوعة بس (floor(الرصيد/10)×10) والباقي (< 10) بيفضل في التطبيق.
export const RED_SQ=10;                        // قيمة «وحدة» الأحمر عند السيرفر (p_sq)
export const RED_MIN=10;                       // أقل باقي يستاهل كوبون أحمر
export const RED_DENOMS=[50,30,20,10];         // الفئات، الأكبر أولاً (أقل عدد مربعات)
export const RED_LABEL='🔴 كوبون معرض أحمر (فئات 10/20/30/50)';   // سبب الحركة في السجل (نفس النوع fair)
export const RED_NOTE='يُصرف في المعرض فقط · يُسلَّم كاملًا والفكة من البائع';
export const RED_VENDOR_NOTE='الكوبون الأحمر بيتسلّم كاملًا والفكة من عند البائع';
// قيمة الأحمر لباقي معيّن: مضاعف الـ10 تحت الباقي (أقل من 10 ← صفر)
export const redValue=(rest)=>{ const r=int(rest); return r>=RED_MIN?Math.floor(r/RED_SQ)*RED_SQ:0; };
// توزيع القيمة على الفئات: أكبر فئة أولاً. 80 ← [50,30]، 40 ← [30,10]، 90 ← [50,30,10]
export function denomsOf(value){ let v=Math.max(0,int(value)); const out=[]; for(const d of RED_DENOMS) while(v>=d){ out.push(d); v-=d; } return out; }
export const denomText=(value)=>denomsOf(value).join('+');
export const redLabel=(seq,i)=>`${seq}-R${i}`;   // رقم المربع الأحمر (R عشان ما يتلخبطش مع مربعات الأبيض بنفس الكود)
// خطة المخدوم كاملة من رصيده: أبيض (مضاعفات 100) + أحمر (من الباقي) + الباقي النهائي في التطبيق
export function planOf(balance){
  const b=int(balance), w=squaresOf(b,SQ), rv=redValue(w.rest), dn=denomsOf(rv);
  return {squares:w.squares,value:w.value,restAfterWhite:w.rest,redValue:rv,redDenoms:dn,redCount:dn.length,rest:w.rest-rv};
}
// الأهلية للمعرض كله (أبيض أو أحمر): نفس شروط eligibility بس الحد الأدنى 10 بدل 100
export function eligibilityAll(r){
  if(!r) return {ok:false,reason:'unknown'};
  if(r.orphan) return {ok:false,reason:'unknown'};
  if(r.archived) return {ok:false,reason:'graduate'};
  if(int(r.grades_n)>1) return {ok:false,reason:'dup_name'};
  const b=int(r.balance);
  if(b<=0) return {ok:false,reason:'zero'};
  if(b<RED_MIN) return {ok:false,reason:'tiny'};
  return {ok:true,reason:''};
}
// يقسم صفوف الأرصدة: eligible فيهم {squares,value (أبيض), redValue, redDenoms, restAfterWhite, rest (النهائي)}
export function partitionAll(rows){
  const eligible=[], excluded=[];
  for(const r of rows||[]){
    const e=eligibilityAll(r);
    if(e.ok) eligible.push({...r,...planOf(r.balance)}); else excluded.push({row:r,reason:e.reason});
  }
  return {eligible,excluded};
}
// إجماليات الاختيار (أبيض + أحمر). withRed=false ← الأحمر مش داخل في الإصدار (والباقي = بعد الأبيض بس)
export function selTotalsAll(rows,withRed=true){
  const T={students:0,white:{students:0,squares:0,value:0},red:{students:0,coupons:0,value:0,counts:{50:0,30:0,20:0,10:0}},rest:0};
  for(const r of rows||[]){
    const w=r.squares>0, rd=withRed&&r.redValue>0;
    if(!w&&!rd) continue;
    T.students++; T.rest+=rd?r.rest:r.restAfterWhite;
    if(w){ T.white.students++; T.white.squares+=r.squares; T.white.value+=r.value; }
    if(rd){ T.red.students++; T.red.coupons++; T.red.value+=r.redValue; for(const d of r.redDenoms) T.red.counts[d]++; }
  }
  return T;
}
export function denomCounts(items){ const c={50:0,30:0,20:0,10:0}; for(const it of items||[]) for(const d of denomsOf(it.value)) c[d]++; return c; }
export const countsText=(c)=>RED_DENOMS.map(d=>`${d}×${(c&&c[d])||0}`).join(' · ');
// معاينة الأحمر محلياً على الباقي بعد الأبيض (187 ← 80 مش 180). whiteItems = رد معاينة الأبيض من السيرفر،
// redOnlyItems = رد معاينة (p_sq=10) لمن رصيده < 100 (مالوش أبيض) عشان الكود الجاي. بيرجّع {items,skipped}
export function redPreview(whiteItems,redOnly){
  const items=[], skipped=[];
  for(const it of whiteItems||[]){
    const v=redValue(it.rest); if(!v) continue;
    items.push({...it,balance:it.rest,squares:v/RED_SQ,value:v,rest:it.rest-v,voided:false,parts:splitParts(v/RED_SQ).map(p=>({serial:null,...p}))});
  }
  for(const it of (redOnly&&redOnly.items)||[]){
    if(it.balance!=null&&it.balance>=SQ){ skipped.push({key:it.key,name:it.name,reason:'changed',balance:it.balance}); continue; }   // رصيده زاد عن ١٠٠ من وقت القائمة: مش هيتعالج كأحمر لوحده
    items.push(it);
  }
  for(const s of (redOnly&&redOnly.skipped)||[]) skipped.push(s);
  return {items,skipped};
}
export function redResult(items,skipped=[],extra={}){
  return {batchId:null,date:extra.date||'',sq:RED_SQ,red:true,students:items.length,squares:items.reduce((s,x)=>s+x.squares,0),total:items.reduce((s,x)=>s+x.value,0),voided:false,items,skipped};
}
// المفاتيح اللي ينفع تتبعت للأحمر دلوقتي حسب الأرصدة الفعلية من السيرفر: ≥ 10 و< 100 بس (حماية: p_sq=10 على رصيد ≥ 100 بيصدر أحمر كبير غلط)
export function redSafeKeys(keys,balanceOf){
  const ok=[], held=[];
  for(const k of keys||[]){ const b=balanceOf(k); if(b!=null&&b>=RED_MIN&&b<SQ) ok.push(k); else held.push(k); }
  return {ok,held};
}

// رد السيرفر (paper_preview / paper_issue / paper_reprint) → شكل ثابت
export function parseIssue(j){
  const o=j&&typeof j==='object'?j:{};
  const items=(Array.isArray(o.issued)?o.issued:[]).filter(x=>x&&x.key).map(x=>({
    key:String(x.key),name:String(x.name||x.key),grade:x.grade?String(x.grade):'',code:String(x.code||''),seq:int(x.seq),
    balance:x.balance==null?null:int(x.balance),squares:int(x.squares),value:int(x.value),rest:x.rest==null?null:int(x.rest),voided:!!x.voided,
    parts:(Array.isArray(x.parts)?x.parts:[]).map(p=>({serial:p.serial==null?null:int(p.serial),part:int(p.part)||1,parts:int(p.parts)||1,from:int(p.from),to:int(p.to)}))
  }));
  const skipped=(Array.isArray(o.skipped)?o.skipped:[]).filter(x=>x&&x.key).map(x=>({key:String(x.key),name:String(x.name||x.key),reason:String(x.reason||''),balance:int(x.balance)}));
  const sqv=int(o.sq)||SQ;
  return {batchId:o.batch_id||null,date:o.date?String(o.date):'',sq:sqv,red:sqv===RED_SQ,students:int(o.students),squares:int(o.squares),total:int(o.total),voided:!!o.voided,items,skipped};
}
// كوبون ورقي لكل جزء (part): {name,grade,code,seq,serial,part,parts,from,to,squares,value,voided}
export function couponsOf(items,sq=SQ){
  const out=[];
  for(const it of items||[]) for(const p of it.parts||[]) out.push({
    name:it.name,grade:it.grade,code:it.code,seq:it.seq,serial:p.serial,part:p.part,parts:p.parts,from:p.from,to:p.to,
    squares:p.to-p.from+1,value:(p.to-p.from+1)*sq,voided:!!it.voided,red:sq===RED_SQ});
  return out;
}
export const chunk=(a,n)=>{ const o=[]; for(let i=0;i<a.length;i+=n) o.push(a.slice(i,i+n)); return o; };
// صفوف المربعات (١٠ في الصف) بأرقامها: from..to
export function squareRows(from,to,perRow=PER_ROW){
  const all=[]; for(let i=from;i<=to;i++) all.push(i);
  return chunk(all,perRow);
}
export const serialText=(s)=>s==null?'—':pad(s,4);

// ===== تصميم الصفحات =====
export function nameSize(name){ const n=String(name||'').length; return n<=18?8.2:n<=26?6.8:n<=34?5.6:4.8; }   // مم

// (v9.551.7) الكوبون الأحمر: خلفية متدرجة بدون صورة (من غير عملة H)، فئات 50/30/20/10، ونص «يُصرف في المعرض فقط…»
export function redCouponHtml(c,o={}){
  const date=o.date||'', stamp=o.stamp||'', mark=c.voided?'ملغي':(o.mark||'');
  const boxes=denomsOf(c.value).map((v,i)=>`<div class="sq"><span class="c">${esc(c.code)}</span><span class="v">${v}</span><span class="n">${esc(redLabel(c.seq,i+1))}</span></div>`).join('');
  return `<div class="cp red">${mark?`<div class="wm">${esc(mark)}</div>`:''}
<div class="hd">
<div class="tl">للتسوية</div>
<div class="nm" style="font-size:${nameSize(c.name)}mm">${esc(c.name)}</div>
<div class="ch"><b>${esc(c.code)}</b><span>رقم ${esc(serialText(c.serial))}</span><span>أحمر</span>${c.grade?`<span>${esc(c.grade)}</span>`:''}</div>
<div class="rw"><div class="tt"><small>الإجمالي</small><b>${num(c.value)}</b></div>${stamp?`<div class="seal sl"><img class="stp" src="${esc(stamp)}" alt=""></div>`:'<div class="seal">الختم</div>'}<div class="sg"><i></i><small>توقيع المالك${date?' · <bdi dir="ltr">'+esc(date)+'</bdi>':''}</small></div></div>
</div><div class="sqs"><div class="sr">${boxes}</div><div class="rn">${esc(RED_NOTE)}</div></div></div>`;
}
export function couponHtml(c,o={}){
  if(c&&c.red) return redCouponHtml(c,o);
  const bg=o.bg||'', date=o.date||'', sq=o.sq||SQ, stamp=o.stamp||'';   // (v9.551.3) stamp = رابط صورة ختم الكنيسة (اختياري)
  const mark=c.voided?'ملغي':(o.mark||'');
  const rows=c.blank?[Array.from({length:PER_ROW},(_,i)=>i+1)]:squareRows(c.from,c.to);
  const sqs=rows.map(r=>`<div class="sr">${r.concat(Array(PER_ROW-r.length).fill(0)).map(n=>n
    ?`<div class="sq"><span class="c">${esc(c.code)}</span><span class="v">${c.blank?'':sq}</span><span class="n">${c.blank?pad(n,2):squareLabel(c.seq,n)}</span></div>`
    :'<div class="sq e"></div>').join('')}</div>`).join('');
  const nameHtml=c.blank?'<span class="bl"></span>':esc(c.name);
  const valHtml=c.blank?'<span class="bl w"></span>':num(c.value);
  return `<div class="cp">${mark?`<div class="wm">${esc(mark)}</div>`:''}
<div class="hd"${bg?` style="background-image:url('${esc(bg)}')"`:''}>
<div class="tl">للتسوية</div>
<div class="nm" style="font-size:${c.blank?7:nameSize(c.name)}mm">${nameHtml}</div>
<div class="ch"><b>${esc(c.code)}</b><span>رقم ${esc(c.blank?c.serial:serialText(c.serial))}</span>${c.grade?`<span>${esc(c.grade)}</span>`:''}${c.parts>1?`<span>${c.part} من ${c.parts}</span>`:''}</div>
<div class="rw"><div class="tt"><small>الإجمالي</small><b>${valHtml}</b></div>${stamp?`<div class="seal sl"><img class="stp" src="${esc(stamp)}" alt=""></div>`:'<div class="seal">الختم</div>'}<div class="sg"><i></i><small>توقيع المالك${date?' · <bdi dir="ltr">'+esc(date)+'</bdi>':''}</small></div></div>
</div><div class="sqs">${sqs}</div></div>`;
}
export function couponPages(coupons,o={}){
  return chunk(coupons,PER_PAGE).map(g=>`<div class="pg">${g.map(c=>couponHtml(c,o)).join('')}</div>`).join('');
}
// كوبونات الطوارئ الفاضية (اسم/قيمة بخط اليد، من غير خصم)
export function emergencyCoupons(n=EMERGENCY){
  return Array.from({length:n},(_,i)=>({blank:true,name:'',grade:'',code:'EM-'+pad(i+1,2),seq:0,serial:'EM-'+pad(i+1,2),part:1,parts:1,from:1,to:PER_ROW,squares:PER_ROW,value:0}));
}
// ٣ كوبونات تجربة (بدون بيانات حقيقية)
export function testCoupons(sq=SQ){
  return [1,2,3].map(i=>({name:'تجربة طباعة '+i,grade:'الصف',code:'A-00',seq:0,serial:i,part:1,parts:1,from:1,to:13,squares:13,value:13*sq,voided:false}));
}

// عيّنتين حمرا للتجربة (80 = 50+30 و40 = 30+10)
export function testRedCoupons(){
  return [80,40].map((v,i)=>({name:'تجربة طباعة أحمر '+(i+1),grade:'الصف',code:'A-00',seq:0,serial:i+1,part:1,parts:1,from:1,to:v/RED_SQ,squares:v/RED_SQ,value:v,voided:false,red:true}));
}

// ===== الكشوف =====
const th=(a)=>a.map(x=>`<th>${x}</th>`).join('');
function tablePages(title,sub,head,rows,perPage,cls,foot=''){
  return chunk(rows.length?rows:[[]],perPage).map((g,i,all)=>`<div class="pg sh ${cls}"><h1>${esc(title)}</h1><div class="sub">${sub} · صفحة ${i+1} من ${all.length}</div>
<table><thead><tr>${th(head)}</tr></thead><tbody>${g.map(r=>r.length?`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`:'').join('')}</tbody></table>${foot&&i===all.length-1?`<p class="note">${esc(foot)}</p>`:''}</div>`).join('');
}
const serialsOf=(it)=>{ const s=it.parts.map(p=>p.serial).filter(x=>x!=null); return s.length?s.map(serialText).join('، '):'—'; };
// (v9.551.7) الصفوف: الأبيض ثم الأحمر (المخدوم اللي عنده الاتنين بيظهر مرتين بسيريالين مختلفين). النوع بيتضاف كعمود لو فيه أحمر
const typeText=(it)=>it.red?'🔴 أحمر '+denomText(it.value):'أبيض';
const allRows=(items,redItems)=>[...(items||[]).map(it=>({it,red:false})),...(redItems||[]).map(it=>({it:{...it,red:true},red:true}))];
export function signSheet(items,o={}){
  const red=o.redItems||[], hasRed=red.length>0, L=allRows(items,red);
  const rows=L.map(({it},i)=>[String(i+1),`<bdi dir="ltr">${esc(it.code)}</bdi>`,esc(it.name),esc(it.grade||'—'),...(hasRed?[esc(typeText(it))]:[]),num(it.value),`<bdi dir="ltr">${serialsOf(it)}</bdi>`,'']);
  const head=['م','الكود','الاسم','الصف',...(hasRed?['النوع']:[]),'القيمة','رقم الكوبون','توقيع المخدوم'];
  const n=new Set(L.map(x=>x.it.key)).size;
  return tablePages('كشف تسليم كوبونات المعرض',`<bdi dir="ltr">${esc(o.date||'')}</bdi> · ${n} مخدوم`,head,rows,22,'sign');
}
export function vendorSheet(items,o={}){
  const red=o.redItems||[], hasRed=red.length>0, L=allRows(items,red);
  const rows=L.map(({it})=>[`<bdi dir="ltr">${esc(it.code)}</bdi>`,esc(it.name),...(hasRed?[esc(typeText(it))]:[]),num(it.value),String(it.squares),`<bdi dir="ltr">${serialsOf(it)}</bdi>`]);
  const head=['الكود','الاسم',...(hasRed?['النوع / الفئات']:[]),'القيمة',hasRed?'المربعات / الوحدات':'المربعات','رقم الكوبون'];
  return tablePages('نسخة البائعين — كوبونات المعرض',`<bdi dir="ltr">${esc(o.date||'')}</bdi> · للتحقق وقت الشراء`,head,rows,34,'vend',hasRed?RED_VENDOR_NOTE:'');
}
export function summaryPage(items,o={}){
  const red=o.redItems||[], hasRed=red.length>0, nr=o.noRest;
  let h=`<div class="pg sh sum"><h1>إجماليات كوبونات المعرض (للجرد)</h1><div class="sub"><bdi dir="ltr">${esc(o.date||'')}</bdi>${o.batchId?' · دفعة <bdi dir="ltr">'+esc(String(o.batchId).slice(0,8))+'</bdi>':''}</div>`;
  const total=items.reduce((s,x)=>s+x.value,0), sqs=items.reduce((s,x)=>s+x.squares,0);
  if(items.length){
    const coupons=couponsOf(items,o.sq||SQ), rest=items.reduce((s,x)=>s+(x.rest||0),0);
    const byG=new Map(); for(const it of items){ const k=it.grade||'—'; const g=byG.get(k)||{n:0,v:0}; g.n++; g.v+=it.value; byG.set(k,g); }
    h+=`<table><tbody>
<tr><th>عدد المخدومين</th><td>${items.length}</td></tr>
<tr><th>عدد الكوبونات الورقية</th><td>${coupons.length}</td></tr>
<tr><th>عدد المربعات</th><td>${num(sqs)}</td></tr>
<tr><th>إجمالي القيمة المطبوعة</th><td>${num(total)}</td></tr>
${hasRed?'':`<tr><th>الباقي في التطبيق (أقل من قيمة المربع)</th><td>${nr?'—':num(rest)}</td></tr>`}
${[...byG.entries()].map(([k,g])=>`<tr><th>${esc(k)}</th><td>${g.n} مخدوم · ${num(g.v)} كوبون</td></tr>`).join('')}
</tbody></table>
<p class="note">للجرد آخر المعرض: <b>المربعات المقصوصة + المربعات الباقية مع المخدومين = ${num(sqs)}</b> (إجمالي ${num(total)} كوبون). المربع المتبقي بيرجع لرصيد صاحبه في التسوية.</p>`;
  }
  if(hasRed){
    const cnt={50:0,30:0,20:0,10:0}; for(const it of red) for(const d of denomsOf(it.value)) cnt[d]++;
    const rv=red.reduce((s,x)=>s+x.value,0), redKeys=new Set(red.map(x=>x.key));
    // الباقي النهائي في التطبيق = كسور الأحمر + كسور اللي خدوا أبيض بس (من غير أحمر)
    const rest=red.reduce((s,x)=>s+(x.rest||0),0)+items.filter(x=>!redKeys.has(x.key)).reduce((s,x)=>s+(x.rest||0),0);
    const keys=new Set([...items.map(x=>x.key),...redKeys]);
    h+=`<h2>🔴 كوبونات حمرا</h2><table><tbody>
<tr><th>عدد المخدومين</th><td>${red.length}</td></tr>
<tr><th>عدد الكوبونات الحمرا</th><td>${red.length}</td></tr>
<tr><th>المربعات لكل فئة</th><td><bdi dir="ltr">${esc(countsText(cnt))}</bdi></td></tr>
<tr><th>إجمالي القيمة</th><td>${num(rv)}</td></tr>
<tr><th>الباقي في التطبيق (مجموع الكسور اللي أقل من 10)</th><td>${nr?'—':num(rest)}</td></tr>
</tbody></table>
<table style="margin-top:4mm"><tbody><tr><th>الإجمالي الكلي (أبيض + أحمر)</th><td>${keys.size} مخدوم · ${num(total+rv)} كوبون</td></tr></tbody></table>
<p class="note">${esc(RED_VENDOR_NOTE)}.</p>`;
  }
  return h+'</div>';
}

// ===== الـCSS (للطباعة فقط) =====
export function printCss(id='fp'){
  const I='#'+id;
  return `@page{size:A4;margin:0}
@media screen{${I}{display:none}}
@media print{body>*:not(${I}){display:none!important}html,body{margin:0!important;padding:0!important;background:#fff!important}
${I}{display:block;direction:rtl;font-family:Cairo,Tahoma,Arial,sans-serif;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}
${I} *{box-sizing:border-box;margin:0;padding:0}
${I} .pg{width:210mm;height:297mm;padding:11.5mm 10mm;page-break-after:always;break-after:page;overflow:hidden;background:#fff}
${I} .pg:last-child{page-break-after:auto;break-after:auto}
${I} .cp{position:relative;width:190mm;height:88mm;margin-bottom:5mm;border:.4mm solid #b98a1b;border-radius:3mm;overflow:hidden;background:#fff7e0}
${I} .cp:last-child{margin-bottom:0}
${I} .wm{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:18mm;font-weight:900;color:rgba(235,60,60,.5);transform:rotate(-10deg);z-index:9;letter-spacing:1mm}
${I} .hd{position:relative;height:51mm;background-color:#0a0f33;background-size:cover;background-position:center 52%;color:#fff}
${I} .hd>*{position:absolute}
${I} .tl{left:5mm;top:4mm;width:20mm;height:12mm;border:.3mm dashed #f2cf6b;border-radius:1.5mm;color:#f2cf6b;font-size:2.4mm;text-align:center;padding-top:7.5mm;background:rgba(5,8,30,.55)}
${I} .nm{left:28mm;right:58mm;top:4mm;height:13mm;display:flex;align-items:center;font-weight:800;color:#ffd966;text-shadow:0 .3mm .8mm #000;line-height:1.15;white-space:nowrap}
${I} .bl{display:inline-block;width:80mm;border-bottom:.3mm solid #ffd966;height:8mm}
${I} .bl.w{width:34mm}
${I} .ch{left:5mm;right:58mm;top:19mm;display:flex;gap:2mm;align-items:center;font-size:3mm}
${I} .ch span,${I} .ch b{padding:.6mm 2.2mm;border-radius:2mm;background:rgba(5,8,30,.65);border:.25mm solid #f2cf6b;color:#fff}
${I} .ch b{font-size:4.4mm;color:#ffd966;direction:ltr}
${I} .rw{left:5mm;right:58mm;top:30mm;height:17.5mm;display:flex;align-items:center;gap:3mm;background:rgba(5,8,30,.6);border-radius:2.5mm;padding:0 3mm}
${I} .tt{flex:1;display:flex;align-items:baseline;gap:2.5mm;direction:rtl}
${I} .tt small{font-size:2.8mm;color:#ddd}
${I} .tt b{font-size:11mm;line-height:1;color:#ffd966;direction:ltr;text-shadow:0 .3mm .8mm #000}
${I} .seal{width:13mm;height:13mm;border:.3mm dashed #f2cf6b;border-radius:50%;font-size:2.2mm;text-align:center;padding-top:5mm;color:#f2cf6b;flex:none}
${I} .seal.sl{width:25mm;height:17.5mm;border:none;border-radius:0;padding:0;position:relative}
${I} .stp{position:absolute;left:0;top:-4.35mm;width:25mm;height:25mm;border-radius:50%;object-fit:cover;background:transparent;display:block}
${I} .sg{width:34mm;flex:none;text-align:center}
${I} .sg i{display:block;border-bottom:.3mm solid #f2cf6b;height:7mm;margin-bottom:.8mm}
${I} .sg small{font-size:2.3mm;color:#ddd}
${I} .sqs{height:37mm;padding:2.5mm 3mm;background:#fff7e0}
${I} .sr{display:flex;height:15.5mm;direction:ltr}
${I} .sq{flex:0 0 18.4mm;height:15.5mm;border:.2mm dashed #a37f2a;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.1;direction:ltr}
${I} .sq.e{border:none}
${I} .sq .c,${I} .sq .n{font-size:2.5mm;font-weight:700;color:#6b4e0e}
${I} .sq .v{font-size:5.4mm;font-weight:900;color:#111a44;min-height:5.4mm}
${I} .cp.red{border-color:#8a1c0c;background:#fff1ea}
${I} .cp.red .hd{background-color:#a3240f;background-image:linear-gradient(135deg,#6e0d0d 0%,#b8301a 55%,#e5782a 100%)}
${I} .cp.red .nm,${I} .cp.red .tt b,${I} .cp.red .ch b{color:#fff}
${I} .cp.red .tl,${I} .cp.red .seal,${I} .cp.red .ch span{border-color:#ffd0b8;color:#ffe3d3}
${I} .cp.red .sg i{border-bottom-color:#ffd0b8}
${I} .cp.red .sqs{background:#fff1ea}
${I} .cp.red .sq{flex:0 0 28mm;margin-right:2mm;border:.25mm dashed #8a1c0c}
${I} .cp.red .sq .c,${I} .cp.red .sq .n{color:#7a1a0c}
${I} .cp.red .sq .v{color:#8a1c0c;font-size:8.5mm}
${I} .cp.red .rn{margin-top:3mm;border:.3mm solid #8a1c0c;border-radius:1.5mm;padding:1.6mm 2mm;font-size:3.7mm;font-weight:800;color:#8a1c0c;text-align:center;background:#fff}
${I} .sh h1{font-size:6mm;font-weight:800;margin-bottom:1.5mm}
${I} .sh h2{font-size:4.8mm;font-weight:800;margin:6mm 0 2mm}
${I} .sh .sub{font-size:3.2mm;color:#444;margin-bottom:4mm}
${I} .sh table{width:100%;border-collapse:collapse;font-size:3.4mm}
${I} .sh th,${I} .sh td{border:.2mm solid #777;padding:1mm 1.6mm;text-align:right}
${I} .sh th{background:#eee;font-weight:800}
${I} .sh.sign td{height:10.5mm}
${I} .sh.sign td:last-child{width:48mm}
${I} .sh.vend td{height:7mm}
${I} .sh.sum th{width:95mm}
${I} .sh .note{margin-top:6mm;font-size:3.4mm;line-height:1.7}
}`;
}
// المستند كله: mode = all | coupons | sheets. الترتيب: أبيض ← أحمر (قسم منفصل بصفحاته) ← طوارئ ← الكشوف (أبيض + أحمر)
export function buildDoc({items=[],redItems=[],sq=SQ,date='',bg='',stamp='',mode='all',mark='',emergency=false,batchId=null,noRest=false}={}){
  const coupons=couponsOf(items,sq), redCoupons=couponsOf(redItems,RED_SQ), o={bg,date,sq,mark,stamp};
  let h='';
  if(mode!=='sheets'){ h+=couponPages(coupons,o); if(redCoupons.length) h+=couponPages(redCoupons,{bg,date,sq:RED_SQ,mark,stamp}); if(emergency) h+=couponPages(emergencyCoupons(),{bg,date,sq,mark:'',stamp}); }
  if(mode!=='coupons'&&(items.length||redItems.length)){ h+=signSheet(items,{date,redItems})+vendorSheet(items,{date,redItems})+summaryPage(items,{date,sq,batchId,noRest,redItems}); }
  return h;
}
