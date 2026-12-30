-- شغله في SQL Editor بعد treasure_exam.sql و _dates و _state و _card. كله جوه rollback: مفيش أي بيانات بتفضل.
begin;
select set_config('request.jwt.claims','{"role":"authenticated","app_metadata":{"role":"owner"}}',true);
do $t$
declare p uuid:=gen_random_uuid(); u uuid:=gen_random_uuid(); p2 uuid:=gen_random_uuid(); u2 uuid:=gen_random_uuid(); r jsonb; qs jsonb; a treasure_attempts; i int; c int;
  owner_c text:='{"role":"authenticated","app_metadata":{"role":"owner"}}';
begin
  assert treasure_tier(9)=0 and treasure_tier(24)=10 and treasure_tier(74)=50 and treasure_tier(99)=75 and treasure_tier(100)=100;
  insert into app_meta(key,value) values('coupon_start','2026-01-01') on conflict(key) do nothing;
  insert into profiles(id,auth_uid,code,name,name_norm,grade,gender)
    select p,u,'ZZTEST','زد امتحان كنوز',norm_name('زد امتحان كنوز'),grade,gender from profiles limit 1;
  perform owner_treasure_new();
  select jsonb_agg(jsonb_build_object('book','mar','q','س'||n,'opts',jsonb_build_array('أ','ب','ج'),'ans',1)) into qs from generate_series(1,40) n;
  begin perform owner_treasure_upload(array['mar'],qs-0); raise exception 'NOT_BLOCKED'; exception when invalid_parameter_value then null; end;
  perform owner_treasure_upload(array['mar'],qs);
  perform owner_treasure_save(true,current_date+30);
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',u)::text,true);
  assert treasure_state(p)->>'state'='date', 'قبل التاريخ';
  perform set_config('request.jwt.claims',owner_c,true);
  perform owner_treasure_save(true,current_date-1);
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',u)::text,true);
  assert treasure_start(p)->>'state'='resume';
  for i in 0..39 loop
    r := treasure_question(p); assert not (r ? 'ans') and (r->>'idx')::int=i, 'سؤال من غير إجابة';
    select * into a from treasure_attempts where profile_id=p;
    select n-1 into c from jsonb_array_elements_text(a.draw->i->'o') with ordinality x(v,n) where v='1';
    r := treasure_answer(p,i,c); assert (r->>'correct')::boolean;
  end loop;
  assert (r->>'score')::int=100 and (r->>'done')::boolean, 'المجموع 100';
  assert treasure_start(p)->>'state'='done', 'مفيش محاولة تانية';
  perform set_config('request.jwt.claims','{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000000"}',true);
  begin perform treasure_state(p); raise exception 'NOT_BLOCKED'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',owner_c,true);
  perform owner_treasure_approve(a.id);
  begin perform owner_treasure_approve(a.id); raise exception 'NOT_BLOCKED';
  exception when raise_exception then assert sqlerrm='already_approved', sqlerrm; end;
  -- v9.586: treasure_state (exam · idx · left) من غير ما تبدأ العداد
  perform owner_treasure_new(); perform owner_treasure_upload(array['mar'],qs); perform owner_treasure_save(true,current_date-1);
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',u)::text,true);
  r:=treasure_start(p); assert r->>'state'='resume' and (r->>'idx')::int=0 and r->>'left' is null and r->>'exam' is not null, r::text;
  r:=treasure_state(p); assert (select shown_at is null from treasure_attempts where profile_id=p and exam_id=(r->>'exam')::bigint);
  perform treasure_question(p); r:=treasure_state(p); assert (r->>'left')::int between 0 and 30, r::text;
  perform set_config('request.jwt.claims',owner_c,true);
  -- ===== v9.587 (المرحلة 5) — يتشغل بعد treasure_exam_card.sql =====
  assert treasure_tier(10)=10 and treasure_tier(25)=25 and treasure_tier(49)=25 and treasure_tier(50)=50 and treasure_tier(75)=75, 'الشرائح';
  assert (select count(*) from coupon_ledger where reason='رحلة الكنوز: امتحان '||a.exam_id)=1, 'الكوبونات مرة واحدة';
  -- إجابة صح بعد الوقت = غلط
  select * into a from treasure_attempts where profile_id=p and exam_id=(treasure_current()).id;
  update treasure_attempts set shown_at=now()-interval '40 seconds' where id=a.id;
  select n-1 into c from jsonb_array_elements_text(a.draw->0->'o') with ordinality x(v,n) where v='1';
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',u)::text,true);
  r:=treasure_answer(p,0,c); assert not (r->>'correct')::boolean and (r->>'score')::int=0, 'إجابة متأخرة';
  assert treasure_state(p) ? 'correct', 'شغل treasure_exam_card.sql';
  -- موبايل تاني بنفس الاسم والصف: نفس المحاولة، مفيش محاولة جديدة
  insert into profiles(id,auth_uid,code,name,name_norm,grade,gender)
    select p2,u2,'ZZTEST2',name,name_norm,grade,gender from profiles where id=p;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',u2)::text,true);
  r:=treasure_start(p2); assert (r->>'idx')::int=1, 'محاولة تانية: '||r::text;
  assert (select count(*) from treasure_attempts where exam_id=(treasure_current()).id)=1;
  -- قبل التاريخ: مفيش سؤال
  perform set_config('request.jwt.claims',owner_c,true);
  perform owner_treasure_new(); perform owner_treasure_upload(array['mar'],qs); perform owner_treasure_save(true,current_date+2);
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',u)::text,true);
  assert treasure_state(p)->>'state'='date';
  begin perform treasure_start(p); raise exception 'NOT_BLOCKED'; exception when raise_exception then assert sqlerrm='not_open', sqlerrm; end;
  begin perform treasure_question(p); raise exception 'NOT_BLOCKED'; exception when raise_exception then assert sqlerrm='not_open', sqlerrm; end;
  -- بعد النهاية
  perform set_config('request.jwt.claims',owner_c,true);
  perform owner_treasure_save(true,current_date-10,current_date-3);
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',u)::text,true);
  assert treasure_state(p)->>'state'='ended';
  -- ملف غلط: سؤال مكرر
  perform set_config('request.jwt.claims',owner_c,true);
  perform owner_treasure_new();
  begin perform owner_treasure_upload(array['mar'],jsonb_set(qs,'{1,q}',qs->0->'q')); raise exception 'NOT_BLOCKED';
  exception when invalid_parameter_value then assert sqlerrm='duplicate_question', sqlerrm; end;
  raise notice 'treasure_exam selftest: OK';
end $t$;
rollback;
