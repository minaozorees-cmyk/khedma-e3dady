// (v9.566) «مهامي» — منطق نقي. تشغيل: node tests/missions.test.mjs
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const M=await import('../modules/me/missions.js');
const v=(from,x={})=>({from,active:true,base:3,mult:null,coupons:50,...x});
// المضاعف
assert.equal(M.target(v('x')),3); assert.equal(M.target(v('x',{mult:2})),6);
// الأحد الجاي بتوقيت القاهرة
assert.equal(M.nextSunday('2026-12-24'),'2026-12-27');
assert.equal(M.nextSunday('2026-12-27'),'2027-01-03');
assert.equal(M.cairoDate(Date.parse('2026-12-26T22:30:00Z')),'2026-12-27');
assert.equal(M.weekStart('2027-01-02'),'2026-12-27');
// إعداد كل أسبوع
const l=[v('2026-12-27'),v('2027-01-03',{mult:2})];
assert.equal(M.versionFor(l,'2026-12-20'),null);
assert.equal(M.versionFor(l,'2026-12-27').mult,null);
assert.equal(M.versionFor(l,'2027-01-03').mult,2);
// الظهور والإخفاء
const d={today:'2026-12-24',stop_all:false,missions:{chapters:l}};
assert.equal(M.visibleMissions(d)[0].starts,'2026-12-27');
assert.equal(M.visibleMissions({...d,today:'2026-12-28'})[0].starts,null);
assert.equal(M.visibleMissions({...d,stop_all:true}).length,0);
assert.equal(M.visibleMissions({...d,missions:{chapters:[v('2026-12-13',{active:false})]}}).length,0);
assert.equal(M.visibleMissions(null).length,0);
assert.equal(M.missionsHtml([]),'');
// تنبيه التفعيل
const next={stop_all:false,missions:{chapters:v('x')}};
assert.match(M.checkSave({},next).warn,/وصف بس/);
assert.ok(M.checkSave({},{stop_all:false,missions:{chapters:v('x',{coupons:0})}}).error);
// فحص ثابت: دالتين المالك فيهم فحص الدور (التجربة الفعلية في SQL Editor)
const sql=readFileSync(new URL('../supabase/goal_missions.sql',import.meta.url),'utf8');
assert.equal((sql.match(/my_role\(\)<>'owner'/g)||[]).length,2);
console.log('✓ missions');
