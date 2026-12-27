// (v9.567) تشغيل: node tests/missions-awards.test.mjs — منطق JS + فحص ثابت للـ SQL (التجربة الفعلية: goal_awards_selftest.sql)
// (v9.569) + score/book/tasmee: scoreCount/bookProgress + progressHtml لكل الأنواع + دوال SQL الجديدة
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const M=await import('../modules/me/missions.js');
const r=(c,at='2026-12-28T10:00:00Z',b='a')=>({book_id:b,chapter_num:c,attempted_at:at});
const day='2026-12-30';
assert.equal(M.bestRun([r(3),r(1),r(2),r(5)],day),3);                       // تتالي
assert.equal(M.bestRun([r(1),r(2,undefined,'b')],day),1);                    // نفس السفر
assert.equal(M.bestRun([r(1,'2026-12-26T21:59:00Z'),r(2)],day),1);           // قبل منتصف ليل السبت (القاهرة)
assert.equal(M.bestRun([r(1,'2026-12-26T22:00:00Z'),r(2)],day),2);           // أول الأحد
assert.equal(M.target({base:3,mult:2}),6);
assert.deepEqual(M.bulkItems([{suspect:true},{suspect:false}]),[{suspect:false}]);
assert.match(M.missionsHtml([{key:'chapters',base:3,done:null,starts:null}]),/تعذّر/);
assert.match(M.missionsHtml([{key:'chapters',base:3,done:4,starts:null}]),/3 من 3/);

// (v9.569) scoreCount: أول محاولة + score=total بس، في الأسبوع الحالي
const sc=(score,total,at='2026-12-28T10:00:00Z')=>({score,total,attempted_at:at});
assert.equal(M.scoreCount([sc(7,7),sc(5,7),sc(10,10)],day),2);                // اتنين كاملين بس
assert.equal(M.scoreCount([sc(7,7,'2026-12-19T10:00:00Z')],day),0);           // أسبوع فات
assert.match(M.missionsHtml([{key:'score',base:1,mult:2,done:1,starts:null}]),/1 من 2 امتحان كامل/);

// (v9.569) bookProgress: سفر يتحسب "مكتمل" لما يوصل لعدد إصحاحاته في counts
const br=(b,c)=>({book_id:b,chapter_num:c});
assert.equal(M.bookProgress([br('a',1),br('a',2),br('b',1)],{a:2,b:3}),1);    // a مكتمل (2/2)، b لسه (1/3)
assert.match(M.missionsHtml([{key:'book',base:1,mult:1,done:1,starts:null}]),/1 من 1 أسفار مكتملة/);
assert.match(M.missionsHtml([{key:'tasmee',base:1,starts:null}]),/انتظار تعليم المسؤول/);

const sql=readFileSync(new URL('../supabase/goal_awards.sql',import.meta.url),'utf8');
assert.equal((sql.match(/my_role\(\)<>'owner'/g)||[]).length,7);             // رفض غير المالك (v9.569: +reject2 +grant_tasmee)
assert.match(sql,/unique \(student_key,mission,period\)/);                    // منع الصرف مرتين (كل الأنواع)
assert.match(sql,/goal_awards_profile_uniq/);
assert.match(sql,/interval '15 minutes'[\s\S]*interval '48 hours'/);          // علم التوقيت
assert.match(sql,/void_ledger_entry/);                                        // الإلغاء
// (v9.569) الدوال الجديدة موجودة، والقديمة (goal_candidates/goal_award_of/owner_goal_reject/owner_goal_void) زي ما هي بالظبط
assert.match(sql,/create or replace function public\.goal_score_candidates\(\)/);
assert.match(sql,/create or replace function public\.goal_book_candidates\(\)/);
assert.match(sql,/create or replace function public\.book_chapter_counts\(\)/);
assert.match(sql,/create or replace function public\.owner_grant_tasmee\(p_profile_id uuid\)/);
assert.match(sql,/create or replace function public\.owner_goal_reject2\(p_key text, p_mission text, p_period text\)/);
assert.match(sql,/create or replace function public\.goal_candidates\(\)/);
assert.match(sql,/create or replace function public\.goal_award_of\(p_key text, p_ids uuid\[\], p_week date\)/);
assert.match(sql,/create or replace function public\.owner_goal_reject\(p_key text, p_week date\)/);
assert.match(sql,/create or replace function public\.owner_goal_void\(p_id uuid, p_reason text\)/);
// (v9.570)
assert.doesNotMatch(M.describe({key:'score',base:1}),/10\/10/);
assert.equal(M.stamp('2026-12-27T14:23:00Z'),'27/12 · 04:23 م');
assert.match(M.skewText({ahead:1440}),/مقدّمة ~24 ساعة/);
assert.match(M.skewText({late:7200}),/5 يوم/);
assert.equal(M.skewText(null),'توقيت غير مطابق');
const aw={mission:'chapters',period:'2026-12-27',status:'approved',coupons:50,approved_at:'2026-12-29T10:00:00Z'};
const data={today:day,stop_all:false,missions:{chapters:[{from:'2026-12-27',active:true,base:3,coupons:50}]},done:3,awards:[aw]};
assert.match(M.missionsHtml(M.visibleMissions(data)),/تمت الموافقة · 29\/12 · 50/);
assert.doesNotMatch(M.missionsHtml(M.visibleMissions(data)),/آخر الموافقات/);
assert.match(M.missionsHtml(M.visibleMissions({...data,stop_all:true})),/آخر الموافقات/);
assert.match(M.awardText({...aw,status:'voided',voided_at:'2026-12-30T10:00:00Z'}),/ملغاة/);
const real=Date.now; Date.now=()=>Date.parse('2026-12-31T10:00:00Z');   // ساعة مقدمة يوم واحد
assert.match(M.missionsHtml(M.visibleMissions(data)),/اضبط ساعة الجهاز/);
Date.now=()=>Date.parse('2026-12-30T10:00:00Z');
assert.doesNotMatch(M.missionsHtml(M.visibleMissions(data)),/اضبط ساعة الجهاز/);
Date.now=real;
assert.match(sql,/create or replace function public\.get_my_goal_awards\(p_profile uuid\)/);
assert.match(sql,/revoke all on function public\.get_my_goal_awards\(uuid\) from public, anon;/);
assert.match(sql,/limit 200\) x\);/);
assert.match(readFileSync(new URL('../supabase/goal_missions.sql',import.meta.url),'utf8'),/stale_config[\s\S]*insert into public\.app_meta/);
console.log('✓ missions-awards');
