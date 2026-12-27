-- (v9.571) اختبار ذاتي لنسخ المهمات. شغّله بعد goal_missions.sql و goal_awards.sql. كله begin..rollback ← مفيش أي أثر.
begin;
select set_config('request.jwt.claims','{"role":"authenticated","app_metadata":{"role":"owner"}}',true);
do $t$
declare d date := (now() at time zone 'Africa/Cairo')::date; w date; pa uuid:=gen_random_uuid(); r jsonb; j jsonb; m jsonb; nxt text;
  v_old jsonb; v_new jsonb;
begin
  w := d - extract(dow from d)::int; nxt := to_char(w+7,'YYYY-MM-DD');
  v_old := jsonb_build_object('from',w-7,'active',true,'base',1,'mult',1,'coupons',10,'period','week','note','قديم');
  v_new := jsonb_build_object('from',w-7,'active',true,'base',1,'mult',1,'coupons',20,'period','week','note','جديد');

  -- ١) order by: نسختين بنفس from (الأولى موقوفة) ← الأخيرة تكسب
  insert into app_meta(key,value) values('goal_missions', jsonb_build_object('stop_all',false,'rev',0,'missions',jsonb_build_object(
    'chapters',jsonb_build_array(v_old||'{"coupons":1}', v_new||'{"coupons":2}'),
    'score',   jsonb_build_array(v_old||'{"coupons":3}', v_new||'{"coupons":4}'),
    'book',    jsonb_build_array(v_old||'{"coupons":5}', v_new||'{"coupons":6}'),
    'tasmee',  jsonb_build_array(v_old||'{"active":false}', v_new)))::text)
    on conflict (key) do update set value=excluded.value;
  insert into profiles(id,auth_uid,code,name,name_norm,grade,gender)
    select pa, gen_random_uuid(),'ZZVER','زد اختبار نسخ', public.norm_name('زد اختبار نسخ'), p.grade, p.gender
    from (select grade,gender from profiles limit 1) p;
  insert into books(id,title,data) values('zz_ver','سفر تجربة',
    jsonb_build_object('chapters',jsonb_build_array(jsonb_build_object('chapterNum',1))));
  insert into results(id,profile_id,book_id,chapter_num,attempt_no,score,total,attempted_at,created_at)
    values(gen_random_uuid(),pa,'zz_ver',1,1,1,1,now(),now());
  r := public.owner_grant_tasmee(pa); assert (r->>'coupons')::int=20, 'tasmee: latest wins';
  j := public.owner_goal_pending();
  assert exists(select 1 from jsonb_array_elements(j) e where e->>'profile_id'=pa::text and e->>'mission'='chapters' and (e->>'coupons')::int=2), 'chapters: latest wins';
  assert exists(select 1 from jsonb_array_elements(j) e where e->>'profile_id'=pa::text and e->>'mission'='score' and (e->>'coupons')::int=4), 'score: latest wins';
  assert exists(select 1 from jsonb_array_elements(j) e where e->>'profile_id'=pa::text and e->>'mission'='book' and (e->>'coupons')::int=6), 'book: latest wins';

  -- ٢) book bug: أحدث نسخة موقوفة ← مفيش مرشحين حتى لو فيه أقدم شغالة
  update app_meta set value=jsonb_set(value::jsonb,'{missions,book}',
    jsonb_build_array(v_old, v_new||jsonb_build_object('from',w,'active',false)))::text where key='goal_missions';
  assert not exists(select 1 from public.goal_book_candidates() g where g.profile_id=pa), 'book: disabled stays disabled';

  -- ٣) الحفظ: تكرار قديم يتدمج، وحفظين ورا بعض = نسخة واحدة للأحد الجاي
  r := public.owner_save_goal_missions('{"rev":0,"stop_all":false,"missions":{"tasmee":{"active":true,"base":1,"coupons":30,"note":"أ"}}}');
  r := public.owner_save_goal_missions(jsonb_build_object('rev',(r->>'rev')::int,'stop_all',false,
    'missions',jsonb_build_object('tasmee',jsonb_build_object('active',true,'base',1,'coupons',40,'note','ب'))));
  select value::jsonb into m from app_meta where key='goal_missions';
  assert (select count(*) from jsonb_array_elements(m->'missions'->'tasmee') x where x->>'from'=nxt)=1, 'one version for next sunday';
  assert (m->'missions'->'tasmee'->-1->>'coupons')::int=40, 'latest save kept';
  assert (select count(*)=count(distinct x->>'from') from jsonb_array_elements(m->'missions'->'tasmee') x), 'no duplicate from';
  raise notice 'ALL OK';
end $t$;
rollback;
