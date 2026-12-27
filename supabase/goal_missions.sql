-- v9.566: «أهدافي» 2أ — إعدادات المهمات فقط (بدون صرف، بدون جدول جديد، بدون RLS جديدة). شغّل الملف كله مرة. آمن للتكرار.
-- app_meta.key='goal_missions' → {stop_all, stops:[{from,to}], missions:{chapters|score|book|tasmee:[{from,active,base,mult,coupons,period,note}]}}

create or replace function public.get_goal_missions() returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare s jsonb; m jsonb; d date := (now() at time zone 'Africa/Cairo')::date;
begin
  select value::jsonb into s from public.app_meta where key='goal_settings';
  select value::jsonb into m from public.app_meta where key='goal_missions';
  if not coalesce((s->>'active')::boolean,false) or coalesce((m->>'stop_all')::boolean,false) then
    return jsonb_build_object('today',d,'stop_all',true,'missions','{}'::jsonb);
  end if;
  return jsonb_build_object('today',d,'stop_all',false,'missions',coalesce(m->'missions','{}'::jsonb));
end $$;
grant execute on function public.get_goal_missions() to anon, authenticated;

create or replace function public.owner_get_goal_missions() returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare m jsonb;
begin
  if public.my_role()<>'owner' then raise exception 'not_owner' using errcode='42501'; end if;
  select value::jsonb into m from public.app_meta where key='goal_missions';
  return coalesce(m,'{}'::jsonb) || jsonb_build_object('rev',coalesce((m->>'rev')::int,0),'today',(now() at time zone 'Africa/Cairo')::date);
end $$;

create or replace function public.owner_save_goal_missions(p_config jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare m jsonb; ms jsonb; stops jsonb; arr jsonb; i jsonb; v jsonb; k text;
  d date := (now() at time zone 'Africa/Cairo')::date; nxt text; stop boolean; was boolean;
  a boolean; b int; mu int; c int; per text; nt text;
begin
  if public.my_role()<>'owner' then raise exception 'not_owner' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('goal_missions',0));
  nxt := to_char(d + (7 - extract(dow from d)::int),'YYYY-MM-DD');   -- الأحد الجاي
  select value::jsonb into m from public.app_meta where key='goal_missions';
  -- (v9.570) رفض الحفظ من فورم قديم — قبل أي كتابة
  if (p_config->>'rev') is null or (p_config->>'rev')::int <> coalesce((m->>'rev')::int,0) then
    raise exception 'stale_config' using errcode='P0001';
  end if;
  m := coalesce(m,'{}'::jsonb); ms := coalesce(m->'missions','{}'::jsonb); stops := coalesce(m->'stops','[]'::jsonb);
  stop := coalesce((p_config->>'stop_all')::boolean,false); was := coalesce((m->>'stop_all')::boolean,false);
  if stop and not was then
    stops := stops || jsonb_build_array(jsonb_build_object('from',d,'to',null));
  elsif was and not stop then
    select coalesce(jsonb_agg(case when x->>'to' is null then x||jsonb_build_object('to',d) else x end),'[]'::jsonb)
      into stops from jsonb_array_elements(stops) x;
  end if;
  foreach k in array array['chapters','score','book','tasmee'] loop
    i := p_config->'missions'->k;
    continue when i is null;
    a := coalesce((i->>'active')::boolean,false); b := (i->>'base')::int; mu := (i->>'mult')::int;
    c := coalesce((i->>'coupons')::int,0); nt := btrim(coalesce(i->>'note',''));
    if b is null or b not between 1 and 100 or (mu is not null and mu not between 1 and 20)
       or c not between 0 and 100000 or (a and c<1) or char_length(nt)>200 then
      raise exception 'bad_mission' using errcode='22023', detail=k;
    end if;
    per := case when k='book' or (k='tasmee' and i->>'period'='once') then 'once' else 'week' end;
    v := jsonb_build_object('active',a,'base',b,'mult',mu,'coupons',c,'period',per,'note',nt);
    -- أي تعديل لسه ما بدأش يتستبدل؛ السابق يفضل محفوظ لحساب كل أسبوع بإعداداته
    -- (v9.571) from المكرر يتدمج: آخر عنصر هو اللي يفضل
    select coalesce(jsonb_agg(q.x order by q.x->>'from'),'[]'::jsonb) into arr
      from (select distinct on (t.x->>'from') t.x
              from jsonb_array_elements(coalesce(ms->k,'[]'::jsonb)) with ordinality t(x,ord)
             where t.x->>'from' < nxt
             order by t.x->>'from', t.ord desc) q;
    if jsonb_array_length(arr)=0 or ((arr->-1) - 'from') <> v then
      arr := arr || jsonb_build_array(v || jsonb_build_object('from',nxt));
    end if;
    ms := jsonb_set(ms, array[k], arr, true);
  end loop;
  m := jsonb_build_object('stop_all',stop,'stops',stops,'missions',ms,'rev',coalesce((m->>'rev')::int,0)+1);
  insert into public.app_meta(key,value) values('goal_missions',m::text)
    on conflict (key) do update set value=excluded.value, updated_at=now();
  insert into public.audit_log(action,table_name,row_id,detail)
    values('owner_save_goal_missions','app_meta','goal_missions',jsonb_build_object('config',p_config,'email',auth.jwt()->>'email'));
  return m || jsonb_build_object('today',d);
end $$;

revoke all on function public.owner_get_goal_missions() from public, anon;
revoke all on function public.owner_save_goal_missions(jsonb) from public, anon;
grant execute on function public.owner_get_goal_missions() to authenticated;
grant execute on function public.owner_save_goal_missions(jsonb) to authenticated;

-- (v9.571) تنظيف مرة واحدة: دمج النسخ المكررة بنفس from (آخر عنصر يفضل). بيشتغل بس لو فيه تكرار، وقبله نسخة احتياطية.
do $c$
declare m jsonb; ms jsonb; k text; arr jsonb; changed boolean := false;
begin
  perform pg_advisory_xact_lock(hashtextextended('goal_missions',0));
  select value::jsonb into m from public.app_meta where key='goal_missions';
  if m is null then return; end if;
  ms := coalesce(m->'missions','{}'::jsonb);
  for k in select jsonb_object_keys(ms) loop
    select coalesce(jsonb_agg(q.x order by q.x->>'from'),'[]'::jsonb) into arr
      from (select distinct on (t.x->>'from') t.x
              from jsonb_array_elements(ms->k) with ordinality t(x,ord)
             order by t.x->>'from', t.ord desc) q;
    if jsonb_array_length(arr) < jsonb_array_length(ms->k) then
      ms := jsonb_set(ms, array[k], arr); changed := true;
    end if;
  end loop;
  if changed then
    insert into public.app_meta(key,value) values('goal_missions_bak_9571', m::text) on conflict (key) do nothing;
    m := m || jsonb_build_object('missions', ms, 'rev', coalesce((m->>'rev')::int,0)+1);
    update public.app_meta set value=m::text, updated_at=now() where key='goal_missions';
    raise notice 'v9.571: اتدمج التكرار (النسخة القديمة في goal_missions_bak_9571)';
  else
    raise notice 'v9.571: مفيش تكرار';
  end if;
end $c$;

-- ===== ROLLBACK (شيل علامة التعليق وشغّل السطور دي لوحدها) =====
-- drop function if exists public.get_goal_missions();
-- drop function if exists public.owner_get_goal_missions();
-- drop function if exists public.owner_save_goal_missions(jsonb);
-- صف app_meta (goal_missions) يفضل محفوظ؛ مفيش كوبونات اتصرفت في 2أ.

-- ===== ROLLBACK v9.571 → v9.572 =====
-- شغّل goal_missions.sql بتاع v9.572 (= دوال v9.570). البيانات المنضفة سليمة ومش محتاجة إرجاع.
-- لو لازم ترجّع البيانات القديمة (rev بيزيد عشان الفورم القديم يترفض):
-- update public.app_meta a set value=(b.value::jsonb || jsonb_build_object('rev',coalesce((a.value::jsonb->>'rev')::int,0)+1))::text, updated_at=now()
--   from public.app_meta b where a.key='goal_missions' and b.key='goal_missions_bak_9571';
