// (v9.571) حفظ فرق ساعة السيرفر في access.js
// تشغيل: REAL=access TZ=Africa/Cairo node --import ./tests/register.mjs tests/access-offset.test.mjs
import assert from 'node:assert/strict';
import {store} from './stubs/db.js';
let pass=0; const ok=(c,m)=>{ assert.ok(c,m); pass++; console.log('✓',m); };
const DAY=864e5, real=Date.now();
let phone=real+DAY; Date.now=()=>phone;                 // الموبايل مقدّم يوم
const open=new Date(real+DAY/2).toISOString();          // يفتح بعد ١٢ ساعة (سيرفر)
globalThis.__ACC_ROWS=[{book_id:'est',chapter_num:2,opens_at:open}];
let n=0; const fresh=()=>import('../js/access.js?run='+(++n));   // = فتح التطبيق من جديد

let A=await fresh(); globalThis.__SERVER_NOW=real; await A.refresh();
ok(A.lock('est',2)&&A.now()===real,'أونلاين: بساعة السيرفر والإصحاح مقفول');
ok(store.get('dev:accessOff').off===-DAY,'الفرق اتحفظ على مستوى الجهاز');
A=await fresh(); await A.load();
ok(A.lock('est',2),'فتح جديد قبل أي نت: لسه مقفول');
globalThis.__SERVER_NOW=null; globalThis.__ACC_ROWS=null; await A.refresh();
ok(A.lock('est',2)&&A.now()===real,'refresh أوفلاين ما بيصفّرش الفرق');
phone=real+1000; A=await fresh(); await A.load();
ok(A.now()===phone,'الساعة اتظبطت (رجعت لورا): الفرق القديم يتهمل');
store.delete('dev:accessOff'); A=await fresh(); await A.load();
ok(A.now()===phone,'مفيش فرق محفوظ: ساعة الموبايل زي الأول');
console.log('\n'+pass+' passed');
