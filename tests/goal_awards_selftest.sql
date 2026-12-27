-- اختبار ذاتي: الصقه كله في SQL Editor. كله داخل begin..rollback ← مفيش أي أثر.
begin;
select set_config('request.jwt.claims','{"role":"authenticated","app_metadata":{"role":"owner"}}',true);
do $t$
declare w date; pa uuid:=gen_random_uuid(); pb uuid:=gen_random_uuid(); r jsonb; aid uuid; l1 uuid; j jsonb; wtxt text;
begin
  w := (now() at time zone 'Africa/Cairo')::date; w := w - extract(dow from w)::int - 7; wtxt := to_char(w,'YYYY-MM-DD');
  -- (v9.569) إضافة score/book/tasmee لنفس إعدادات المهمات (chapters زي ما هي بالظبط)
  insert into app_meta(key,value) values('goal_missions', jsonb_build_object('stop_all',false,'missions',jsonb_build_object(
    'chapters',jsonb_build_array(jsonb_build_object('from',w,'active',true,'base',2,'mult',1,'coupons',10)),
    'score',   jsonb_build_array(jsonb_build_object('from',w,'active',true,'base',1,'mult',1,'coupons',7)),
    'book',    jsonb_build_array(jsonb_build_object('from',w,'active',true,'base',1,'mult',1,'coupons',5)),
    'tasmee',  jsonb_build_array(jsonb_build_object('from',w,'active',true,'base',1,'mult',1,'coupons',9,'period','week','note','تجربة')))
  )::text) on conflict (key) do update set value=excluded.value;
  insert into profiles(id,auth_uid,code,name,name_norm,grade,gender)
    select x.id, gen_random_uuid(),'ZZTEST', x.n, public.norm_name(x.n), p.grade, p.gender
    from (values(pa,'زد اختبار أ'),(pb,'زد اختبار ب')) x(id,n), (select grade,gender from profiles limit 1) p;
  insert into results(id,profile_id,book_id,chapter_num,attempt_no,score,total,attempted_at,created_at)
    select gen_random_uuid(), q.p, 'zz_test', c, 1, 1, 1, t, t + q.lag
    from (values(pa,interval '1 minute'),(pb,interval '5 days')) q(p,lag), generate_series(1,2) c,
         lateral (select (w+1)::timestamp at time zone 'Africa/Cairo' t) z;
  j := public.owner_goal_pending();
  assert exists(select 1 from jsonb_array_elements(j) e where e->>'profile_id'=pa::text and e->>'mission'='chapters' and not (e->>'suspect')::boolean), 'pending';
  assert exists(select 1 from jsonb_array_elements(j) e where e->>'profile_id'=pb::text and e->>'mission'='chapters' and (e->>'suspect')::boolean), 'time flag';
  -- (v9.569) نفس results الموجودة score=total أول محاولة ← candidate لمهمة score كمان (بنفس علم التوقيت لـ pb)
  assert exists(select 1 from jsonb_array_elements(j) e where e->>'profile_id'=pa::text and e->>'mission'='score' and e->>'period'=wtxt and (e->>'coupons')::int=7 and not (e->>'suspect')::boolean), 'score pending';
  assert exists(select 1 from jsonb_array_elements(j) e where e->>'profile_id'=pb::text and e->>'mission'='score' and (e->>'suspect')::boolean), 'score time flag';

  -- (v9.569) مهمة «إنهاء سفر»: سفر تجربة بإصحاحين؛ pa خلّص الاتنين، pb إصحاح واحد بس
  insert into books(id,title,data) values('zz_book','سفر تجربة',
    jsonb_build_object('chapters',jsonb_build_array(jsonb_build_object('chapterNum',1),jsonb_build_object('chapterNum',2))));
  insert into results(id,profile_id,book_id,chapter_num,attempt_no,score,total,attempted_at,created_at)
    values(gen_random_uuid(),pa,'zz_book',1,1,5,7,now(),now()),(gen_random_uuid(),pa,'zz_book',2,1,6,7,now(),now()),
          (gen_random_uuid(),pb,'zz_book',1,1,5,7,now(),now());
  j := public.owner_goal_pending();
  assert exists(select 1 from jsonb_array_elements(j) e where e->>'profile_id'=pa::text and e->>'mission'='book' and e->>'period'='zz_book' and (e->>'coupons')::int=5), 'book pending (كل الإصحاحات)';
  assert not exists(select 1 from jsonb_array_elements(j) e where e->>'profile_id'=pb::text and e->>'mission'='book'), 'book not pending (إصحاح ناقص)';
  assert (public.book_chapter_counts()->>'zz_book')::int=2, 'book_chapter_counts';

  j := jsonb_build_array(jsonb_build_object('key',public.norm_name('زد اختبار أ'),'week',w),
                         jsonb_build_object('key',public.norm_name('زد اختبار ب'),'week',w));
  r := public.owner_goal_approve(j,true);  assert (r->>'count')::int=1, 'bulk skips flagged';
  r := public.owner_goal_approve(j,true);  assert (r->>'count')::int=0, 'no double pay';
  select id, ledger_id into aid, l1 from goal_awards where profile_id=pa and mission='chapters';
  perform public.owner_goal_void(aid,'اختبار');
  assert (select voided_at is not null from coupon_ledger where id=l1), 'void';
  r := public.owner_goal_approve(jsonb_build_array(j->0),false); assert (r->>'count')::int=1, 're-approve';
  assert (select ledger_id<>l1 from goal_awards where id=aid), 'new ledger row';

  -- (v9.569) اعتماد score و book بصيغة {key,mission,period} الجديدة
  r := public.owner_goal_approve(jsonb_build_array(jsonb_build_object('key',public.norm_name('زد اختبار أ'),'mission','score','period',wtxt)),false);
  assert (r->>'count')::int=1 and (r->>'coupons')::int=7, 'score approve';
  r := public.owner_goal_approve(jsonb_build_array(jsonb_build_object('key',public.norm_name('زد اختبار أ'),'mission','score','period',wtxt)),false);
  assert (r->>'count')::int=0, 'score no double pay';
  r := public.owner_goal_approve(jsonb_build_array(jsonb_build_object('key',public.norm_name('زد اختبار أ'),'mission','book','period','zz_book')),false);
  assert (r->>'count')::int=1 and (r->>'coupons')::int=5, 'book approve';
  r := public.owner_goal_approve(jsonb_build_array(jsonb_build_object('key',public.norm_name('زد اختبار أ'),'mission','book','period','zz_book')),false);
  assert (r->>'count')::int=0, 'book no double pay (unique period=book_id)';

  -- (v9.569) رفض فردي لمهمة score (الدالة الجديدة owner_goal_reject2 — zero لمس لـowner_goal_reject القديمة)
  perform public.owner_goal_reject2(public.norm_name('زد اختبار ب'),'score',wtxt);
  assert exists(select 1 from goal_awards where student_key=public.norm_name('زد اختبار ب') and mission='score' and status='rejected'), 'score reject';
  begin perform public.owner_goal_reject2(public.norm_name('زد اختبار ب'),'score',wtxt); raise exception 'NOT_BLOCKED_REJECT';
  exception when sqlstate 'P0001' then null; end;

  -- (v9.569) منح «التسميع» اليدوي المباشر (بدون pending) + منع تكرار نفس الأسبوع
  r := public.owner_grant_tasmee(pb); assert (r->>'coupons')::int=9, 'tasmee grant';
  begin perform public.owner_grant_tasmee(pb); raise exception 'NOT_BLOCKED_TASMEE';
  exception when sqlstate 'P0001' then null; end;

  -- (v9.569) السجل فيه عمود mission لكل الأنواع
  j := public.owner_goal_history();
  assert exists(select 1 from jsonb_array_elements(j) e where e->>'mission'='book' and e->>'book_title'='سفر تجربة'), 'history book_title';
  assert exists(select 1 from jsonb_array_elements(j) e where e->>'mission'='tasmee' and e->>'status'='approved'), 'history tasmee';

  -- (v9.570) التاريخ في السجل + rev
  assert exists(select 1 from jsonb_array_elements(public.owner_goal_history()) e where e->>'mission'='tasmee' and e->>'approved_at' is not null), 'approved_at';
  declare cfg_before text; n_before bigint;
  begin
    select value into cfg_before from app_meta where key='goal_missions';
    select count(*) into n_before from audit_log where action='owner_save_goal_missions';
    begin perform public.owner_save_goal_missions('{"rev":99,"stop_all":true,"missions":{}}'); raise exception 'NOT_BLOCKED_STALE';
    exception when sqlstate 'P0001' then if sqlerrm<>'stale_config' then raise; end if; end;
    begin perform public.owner_save_goal_missions('{"stop_all":true,"missions":{}}'); raise exception 'NOT_BLOCKED_NOREV';
    exception when sqlstate 'P0001' then if sqlerrm<>'stale_config' then raise; end if; end;
    assert (select value from app_meta where key='goal_missions')=cfg_before, 'stale: no write';
    assert (select count(*) from audit_log where action='owner_save_goal_missions')=n_before, 'stale: no audit';
    assert (public.owner_save_goal_missions('{"rev":0,"stop_all":false,"missions":{}}')->>'rev')::int=1, 'rev bump';
  end;
  -- (v9.570) المخدوم يشوف صفوفه فقط (pa بهوية صاحبه)، وملف غيره مرفوض
  perform set_config('request.jwt.claims',json_build_object('role','authenticated','sub',(select auth_uid from profiles where id=pa))::text,true);
  assert jsonb_array_length(public.get_my_goal_awards(pa))>0, 'my awards';
  assert not exists(select 1 from jsonb_array_elements(public.get_my_goal_awards(pa)) e where e->>'mission'='tasmee'), 'no foreign rows';
  begin perform public.get_my_goal_awards(pb); raise exception 'NOT_BLOCKED_FOREIGN';
  exception when insufficient_privilege then null; end;
  assert not has_function_privilege('anon','public.get_my_goal_awards(uuid)','execute'), 'anon denied';

  perform set_config('request.jwt.claims','{"role":"authenticated","app_metadata":{"role":"student"}}',true);
  begin perform public.owner_goal_approve(j,false); raise exception 'NOT_BLOCKED';
  exception when insufficient_privilege then null; end;
  -- (v9.569) رفض غير المالك للدوال الجديدة
  begin perform public.owner_goal_reject2('x','score',wtxt); raise exception 'NOT_BLOCKED_REJECT2_ROLE';
  exception when insufficient_privilege then null; end;
  begin perform public.owner_grant_tasmee(pa); raise exception 'NOT_BLOCKED_TASMEE_ROLE';
  exception when insufficient_privilege then null; end;
  raise notice 'ALL OK';
end $t$;
rollback;
