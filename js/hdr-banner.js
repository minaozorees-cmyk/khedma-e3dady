// (v9.552) بانر الهيدر الرئيسي: صورة صغيرة يغيّرها المالك حسب المناسبة (كريسماس/قيامة...) خلف عنوان «خدمة إعدادي».
// قراءة عامة بالكامل (anon) زي votd — بدون أي استدعاء أو تعديل في js/sync.js. أي فشل/أوفلاين = العنوان النصي الافتراضي زي ما هو دايمًا.
// صفحة «حسابي» (#/me) عندها مشهدها الخاص (modules/me/index.js) ومتلمسش هنا: البانر بيتخفي بكلاس على body بس.
import {SUPABASE_URL as BASE, SUPABASE_ANON_KEY as KEY} from './config.js';

const CACHE_KEY='hdrBanner';
const TTL=6*60*60*1000;   // ٦ ساعات: كفاية لمناسبة قائمة، وما يثقلش السيرفر

function readCache(){
  try{ const j=JSON.parse(localStorage.getItem(CACHE_KEY)||'null'); return j&&typeof j==='object'?j:null; }
  catch(e){ return null; }
}
function writeCache(data){
  try{ localStorage.setItem(CACHE_KEY, JSON.stringify({...data, at:Date.now()})); }catch(e){}
}

async function fetchBanner(){
  if(!BASE||!KEY) return null;
  const c=new AbortController(), t=setTimeout(()=>c.abort(),6000);
  try{
    const r=await fetch(BASE+'/rest/v1/rpc/get_header_banner',{
      method:'POST',
      headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json'},
      body:'{}',
      signal:c.signal
    });
    if(!r.ok) return null;
    const j=await r.json();
    return j&&typeof j==='object'?{url:j.url||null,enabled:!!j.enabled}:null;
  }catch(e){ return null; }
  finally{ clearTimeout(t); }
}

function applyState(data){
  const img=document.getElementById('hdrBanner');
  const on=!!(data&&data.enabled&&data.url);
  document.body.classList.toggle('hdr-banner-on',on);
  if(!img) return;
  if(on){
    if(img.src!==data.url) img.src=data.url;
  }else{
    img.removeAttribute('src');
  }
}

function onImgError(){
  // فشل تحميل الصورة الفعلي: رجوع فوري للعنوان النصي الافتراضي، بدون أي رسالة للمستخدم
  document.body.classList.remove('hdr-banner-on');
}

function syncRoute(){
  // إخفاء البانر في «حسابي» فقط — صفر لمس في modules/me/index.js أو router.js
  document.body.classList.toggle('hdr-banner-off', location.hash==='#/me');
}

export function initHeaderBanner(){
  const img=document.getElementById('hdrBanner');
  if(img) img.addEventListener('error',onImgError);

  syncRoute();   // (v9.552) أول تنفيذ فورًا، مش بس عند hashchange — لو الصفحة فُتحت مباشرة على #/me
  addEventListener('hashchange',syncRoute);

  const cached=readCache();
  if(cached) applyState(cached);

  const fresh=!cached||(Date.now()-(cached.at||0)>TTL);
  if(fresh){
    fetchBanner().then(data=>{
      if(!data) return;   // أوفلاين/فشل: نكتفي بالكاش أو بالعنوان النصي الافتراضي
      writeCache(data);
      applyState(data);
    });
  }
}
