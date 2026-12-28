-- اختبار ذاتي v9.573: «رحلة الكنوز». الصقه كله في SQL Editor. كله داخل begin..rollback ← مفيش أي أثر.
begin;
select set_config('request.jwt.claims','{"role":"authenticated","app_metadata":{"role":"owner"}}',true);
do $t$
declare pa uuid:=gen_random_uuid(); pb uuid:=gen_random_uuid(); pc uuid:=gen_random_uuid();
  r jsonb; id1 text; startd date;
begin
  startd := (now() at time zone 'Africa/Cairo')::date - 30;

  -- حفظ أولي: rev=0 (لسه مفيش صف) ← كنز واحد (need=2)
  r := public.owner_save_goal_treasures(jsonb_build_object('rev',0,'active',true,'start',startd,
         'items',jsonb_build_array(jsonb_build_object('title','كنز 1','need',2,'coupons',5,'active',true))));
  assert (r->>'rev')::int=1, 'rev=1 after first save';
  id1 := (r->'items'->0->>'id'); assert id1 is not null and id1<>'', 'id generated';

  -- pa+pb: نفس الاسم (اسم مكرر)، كل واحد إصحاح واحد بس، مجموعهم=2 (يعدّي need=2 بس بالدمج) ← suspect
  insert into profiles(id,auth_uid,code,name,name_norm,grade,gender)
    select x.id, gen_random_uuid(),'ZZTEST', x.n, public.norm_name(x.n), p.grade, p.gender
    from (values(pa,'زد كنوز أ'),(pb,'زد كنوز أ'),(pc,'زد كنوز ب')) x(id,n), (select grade,gender from profiles limit 1) p;
  insert into results(id,profile_id,book_id,chapter_num,attempt_no,score,total,attempted_at,created_at) values
    (gen_random_uuid(),pa,'zz_tr',1,1,1,1,now(),now()),
    (gen_random_uuid(),pb,'zz_tr',2,1,1,1,now(),now()),
    (gen_random_uuid(),pc,'zz_tr',1,1,1,1,now(),now()),
    (gen_random_uuid(),pc,'zz_tr',2,1,1,1,now(),now());

  r := public.owner_preview_goal_treasures();
  assert exists(select 1 from jsonb_array_elements(r) e where e->>'student_key'=public.norm_name('زد كنوز أ')
    and (e->>'chapters')::int=2 and (e->>'suspect')::boolean and (e->>'accounts')::int=2), 'merged suspect achieves (raw)';
  assert exists(select 1 from jsonb_array_elements(r) e where e->>'student_key'=public.norm_name('زد كنوز ب')
    and (e->>'chapters')::int=2 and not (e->>'suspect')::boolean), 'single account no suspect';

  -- قبل تاريخ start: ميتحسبش
  insert into results(id,profile_id,book_id,chapter_num,attempt_no,score,total,attempted_at,created_at)
    values(gen_random_uuid(),pc,'zz_tr2',1,1,1,1,(startd-5)::timestamp at time zone 'Africa/Cairo',now());
  r := public.owner_preview_goal_treasures();
  assert (select (e->>'chapters')::int from jsonb_array_elements(r) e where e->>'student_key'=public.norm_name('زد كنوز ب'))=2, 'before-start excluded';

  -- get_goal_treasures (عام): نشط + الكنز الظاهر بس
  r := public.get_goal_treasures();
  assert (r->>'active')::boolean, 'public active';
  assert (r->'items'->0->>'id')=id1, 'public item id';
  assert not (r->'items'->0 ? 'chapters'), 'no student data leaked';

  -- rev قديم مرفوض — بدون أي كتابة
  declare before_val text; before_audit bigint;
  begin
    select value into before_val from app_meta where key='goal_treasures';
    select count(*) into before_audit from audit_log where action='owner_save_goal_treasures';
    begin perform public.owner_save_goal_treasures(jsonb_build_object('rev',0,'active',true,'start',startd,'items','[]'::jsonb));
      raise exception 'NOT_BLOCKED_STALE';
    exception when sqlstate 'P0001' then if sqlerrm<>'stale_config' then raise; end if; end;
    assert (select value from app_meta where key='goal_treasures')=before_val, 'stale: no write';
    assert (select count(*) from audit_log where action='owner_save_goal_treasures')=before_audit, 'stale: no audit';
  end;

  -- id ثابت عند التعديل (rev=1 ← rev=2)
  r := public.owner_save_goal_treasures(jsonb_build_object('rev',1,'active',true,'start',startd,
         'items',jsonb_build_array(jsonb_build_object('id',id1,'title','كنز 1 معدّل','need',2,'coupons',7,'active',true))));
  assert (r->>'rev')::int=2, 'rev=2';
  assert (r->'items'->0->>'id')=id1, 'id unchanged on edit';
  assert (r->'items'->0->>'coupons')='7', 'coupons updated';

  -- حذف كنز موجود ممنوع
  begin perform public.owner_save_goal_treasures(jsonb_build_object('rev',2,'active',true,'start',startd,'items','[]'::jsonb));
    raise exception 'NOT_BLOCKED_DELETE';
  exception when sqlstate '22023' then if sqlerrm<>'cannot_delete_treasure' then raise; end if; end;

  -- الإخفاء (active=false) مسموح ويفضل الid
  r := public.owner_save_goal_treasures(jsonb_build_object('rev',2,'active',true,'start',startd,
         'items',jsonb_build_array(jsonb_build_object('id',id1,'title','كنز 1 معدّل','need',2,'coupons',7,'active',false))));
  assert (r->>'rev')::int=3 and (r->'items'->0->>'active')='false', 'hide allowed';
  r := public.get_goal_treasures(); assert jsonb_array_length(r->'items')=0, 'hidden item not public';

  -- صلاحيات
  assert has_function_privilege('anon','public.get_goal_treasures()','execute'), 'anon allowed get_goal_treasures';
  assert not has_function_privilege('anon','public.owner_get_goal_treasures()','execute'), 'anon denied owner_get';
  assert not has_function_privilege('anon','public.owner_save_goal_treasures(jsonb)','execute'), 'anon denied owner_save';
  assert not has_function_privilege('anon','public.owner_preview_goal_treasures()','execute'), 'anon denied owner_preview';
  assert not has_function_privilege('authenticated','public.goal_treasure_candidates()','execute'), 'authenticated denied internal candidates';

  perform set_config('request.jwt.claims','{"role":"authenticated","app_metadata":{"role":"student"}}',true);
  begin perform public.owner_get_goal_treasures(); raise exception 'NOT_BLOCKED_GET_ROLE';
  exception when insufficient_privilege then null; end;
  begin perform public.owner_save_goal_treasures('{"rev":3}'); raise exception 'NOT_BLOCKED_SAVE_ROLE';
  exception when insufficient_privilege then null; end;
  begin perform public.owner_preview_goal_treasures(); raise exception 'NOT_BLOCKED_PREVIEW_ROLE';
  exception when insufficient_privilege then null; end;

  raise notice 'ALL OK';
end $t$;
rollback;
