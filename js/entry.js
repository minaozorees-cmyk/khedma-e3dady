// (v9.521) شاشة البداية فوق شاشة الدخول: «أنا جديد — أول مرة» / «عندي كود — دخلت قبل كده» + سطر صغير «دخول بالإيميل».
// الأزرار بنفس id القديم (#lnew / #lcode). «دخول بالإيميل» بيفتح شاشة الدخول القديمة (js/login.js) من غير أي تغيير.
import {APP_VERSION} from './version.js';
function injectCss(){
  if(document.getElementById('en-css')) return;
  const s=document.createElement('style'); s.id='en-css';
  s.textContent=`
.en-wrap{position:relative;isolation:isolate;width:100%;max-width:460px;margin:0 auto}
.en-wrap::before{content:"";position:absolute;inset:-5px;border-radius:22px;background:linear-gradient(-45deg,#ffe08a 0%,#b8860b 100%);z-index:-2;pointer-events:none}
.en-wrap::after{content:"";position:absolute;inset:0;border-radius:15px;background:linear-gradient(-45deg,#fff1b8 0%,#d4a017 100%);transform:scale(.95);filter:blur(22px);z-index:-1;pointer-events:none}
.en-card{display:flex;flex-direction:column;gap:14px;padding:1.6em 1.2em 1.2em;background:#000;border-radius:18px;color:#fff}
.en-medal{width:78px;height:78px;margin:0 auto;border-radius:50%;display:grid;place-items:center;font-size:2.2rem;background:radial-gradient(circle at 30% 25%,#2a2515,#000 70%);border:2px solid var(--gold,#E8C468);box-shadow:0 0 0 5px rgba(232,196,104,.12),0 0 28px rgba(232,196,104,.35)}
.en-head{text-align:center;margin:.3em 0 0;font-size:1.35em;font-weight:800;color:#fff}
.en-head span{color:var(--gold-2,#F2D98C)}
.en-sub{text-align:center;color:#a8a8a8;font-size:.88rem;margin:-.5em 0 .3em}
.en-sep{display:flex;align-items:center;gap:10px;color:#B8863B;font-size:.8rem;margin:.2em 0}
.en-sep i{flex:1;height:1px;background:linear-gradient(90deg,transparent,#B8863B,transparent)}
.en-btns{display:flex;flex-direction:column;gap:12px}
.en-btn{position:relative;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;width:100%;min-height:84px;padding:12px 16px;border:none;border-radius:16px;font-family:inherit;cursor:pointer;transition:.4s ease-in-out;color:#171717;background:linear-gradient(-45deg,#F2D98C,#E8C468 55%,#B8863B);box-shadow:inset 0 1px 0 rgba(255,255,255,.5),0 8px 22px rgba(232,196,104,.28)}
.en-btn:active{transform:scale(.98)}
.en-btn b{font-size:1.25rem}
.en-btn small{font-size:.78rem;opacity:.8}
.en-btn::after{content:"";position:absolute;top:0;bottom:0;width:40%;left:-60%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.45),transparent);transform:skewX(-20deg);animation:en-sh 3.4s infinite;pointer-events:none}
.en-btn+.en-btn::after{animation-delay:1.2s}
@keyframes en-sh{0%,60%{left:-60%}100%{left:130%}}
@media (prefers-reduced-motion:reduce){.en-btn::after{animation:none}}
.en-mail,.en-back{align-self:center;background:none;border:none;color:#a8a8a8;font-family:inherit;font-size:.8rem;cursor:pointer;padding:8px}
.en-mail{text-decoration:underline}
.en-mail:hover,.en-back:hover{color:#F2D98C}
.en-ver{text-align:center;color:#a8a8a8;font-size:.68rem;opacity:.7}`;
  document.head.appendChild(s);
}
export function showEntry(root,{onNew,onCode,onEmail,onBack}){
  injectCss();
  root.innerHTML=`<div class="gate"><div class="en-wrap"><div class="en-card">
    <div class="en-medal" aria-hidden="true">📖</div>
    <p class="en-head">خدمة <span>إعدادي</span></p><p class="en-sub">كنيسة العذراء مريم المطرانية — أبوقرقاص</p>
    <div class="en-sep"><i></i><span>اختار طريقة الدخول</span><i></i></div>
    <div class="en-btns">
      <button type="button" class="en-btn" id="lnew"><b>✨ أنا جديد — أول مرة</b><small>سجّل بياناتك مرة واحدة</small></button>
      <button type="button" class="en-btn" id="lcode"><b>🔑 عندي كود — دخلت قبل كده</b><small>استرجع حسابك بالاسم والكود</small></button>
    </div>
    <button type="button" class="en-mail" id="lmail">دخول بالإيميل</button>
    ${onBack?'<button type="button" class="en-back" id="lback">رجوع لاختيار المخدوم</button>':''}
    <div class="en-ver">${APP_VERSION}</div></div></div></div>`;
  const $=(s)=>root.querySelector(s);
  $('#lnew').onclick=onNew; $('#lcode').onclick=onCode; $('#lmail').onclick=onEmail;
  if(onBack) $('#lback').onclick=onBack;
}
