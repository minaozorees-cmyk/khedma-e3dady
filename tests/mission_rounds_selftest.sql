-- الصقه كله في SQL Editor. begin..rollback ← مفيش أثر. النجاح = مفيش خطأ.
begin;
select set_config('request.jwt.claims','{"role":"authenticated","app_metadata":{"role":"owner"}}',true);
do $t$
declare pid uuid:=gen_random_uuid(); k text:=public.norm_name('زد جولات'); s jsonb;
begin
  delete from app_meta where key='goal_rounds';
  insert into profiles(id,auth_uid,code,name,name_norm,grade,gender) select pid,gen_random_uuid(),'ZZTEST','زد جولات',k,grade,gender from profiles limit 1;
  insert into app_meta(key,value) values('coupon_start','2026-01-01') on conflict (key) do nothing;
  perform public.owner_save_mission_round('score','{"active":true,"base":2,"factor":2,"max":8,"coupons":5}');
  insert into results(id,profile_id,book_id,chapter_num,attempt_no,score,total,attempted_at,created_at)
    select gen_random_uuid(),pid,'zz_r',g,1,1,1,now(),now() from generate_series(1,7) g;
  s:=public.mission_round_state(k)->0; assert (s->>'need')::int=2 and (s->>'have')::int=7, s::text;
  perform public.owner_decide_mission_round(k,'score',true);
  s:=public.mission_round_state(k)->0; assert (s->>'need')::int=4 and (s->>'have')::int=5, 'carry over';
  perform public.owner_decide_mission_round(k,'score',false);
  s:=public.mission_round_state(k)->0; assert (s->>'need')::int=4 and (s->>'have')::int=0, 'reject restarts';
  assert public.coupon_balance_of(k)=5, 'balance';
  begin perform public.owner_decide_mission_round(k,'score',true); raise exception 'T'; exception when others then assert sqlerrm='not_ready', sqlerrm; end;
end $t$;
rollback;
