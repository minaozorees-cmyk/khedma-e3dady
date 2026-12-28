-- v9.573: «أهدافي» 3ب — «رحلة الكنوز» (محطات عامة على مجموع الإصحاحات من تاريخ بداية، بدون صرف — الصرف مؤجل لـ3د).
-- إضافات فقط، zero لمس في goal_missions.sql أو goal_awards.sql أو جداولهم. نفس نمط app_meta بدون جدول جديد (زي goals.sql/header_banner.sql).
-- app_meta.key='goal_treasures' → {active, start, items:[{id,title,need,coupons,active}], rev}
-- items[].id: UUID يتولّد مرة واحدة من السيرفر عند الإضافة، وثابت بعد كده (لا يتغيّر عند التعديل). الحذف ممنوع — الإخفاء فقط عبر active=false.
-- الحساب: أول محاولة لكل (سفر، إصحاح) attempt_no=1 من تاريخ start (بتوقيت القاهرة)، مجمّعة بـprofiles.name_norm (تجميع الحسابات المكررة بنفس الاسم).

-- داخلية: مجموع الإصحاحات (أول محاولة) من start لكل اسم + علم ⚠️ (التحقق معتمد على دمج حسابات مكررة فعلاً).
-- الخام فقط (اسم/صف/عدد/علم) — حساب «الكنوز المتحققة» و«إجمالي الكوبونات» بيتعمل JS في modules/me/treasures.js
-- (owner_preview_goal_treasures بيرجّع الخام ده + modules/owner/tools.js بينادي achieved()/totalCoupons() عليه مع S.treasures.items).
create or replace function public.goal_treasure_candidates()
returns table(student_key text, student_name text, grade text, profile_id uuid, accounts int,
              chapters int, suspect boolean)
language sql stable security definer set search_path=public as $$
  with cfg as (select value::jsonb j from app_meta where key='goal_treasures'),
  start as (select coalesce((select (j->>'start')::date from cfg),'1900-01-01'::date) d),
  cfgItems as (select (v->>'need')::int need
               from cfg, jsonb_array_elements(coalesce(j->'items','[]'::jsonb)) v
               where coalesce((v->>'active')::boolean,false)),
  prof as (select id, name, name_norm, grade, archived_at, created_at from profiles where deleted_at is null),
  who as (select name_norm, (array_agg(name order by (archived_at is null) desc, created_at desc))[1] nm,
            (array_agg(grade order by (archived_at is null) desc, created_at desc))[1] gr,
            array_agg(id order by (archived_at is null) desc, created_at desc) ids, count(*)::int n
          from prof group by name_norm),
  -- (attempt_no=1,profile_id,book_id,chapter_num) فريدة أصلاً، فـper_acc عادي count(*)؛ per_name لازم distinct
  -- عشان لو حسابين مكررين حلّوا نفس الإصحاح بالظبط ما يتحسبش مرتين في المجموع المدموج
  fp as (select r.profile_id, r.book_id, r.chapter_num, r.attempted_at from results r
         where r.attempt_no=1 and (r.attempted_at at time zone 'Africa/Cairo')::date >= (select d from start)),
  per_acc as (select profile_id, count(*)::int cnt from fp group by profile_id),
  per_name as (select p.name_norm k, count(distinct (f.book_id,f.chapter_num))::int cnt
               from fp f join prof p on p.id=f.profile_id group by p.name_norm),
  max_acc as (select p.name_norm k, max(coalesce(pa.cnt,0))::int mx
              from prof p left join per_acc pa on pa.profile_id=p.id group by p.name_norm)
  select who.name_norm, who.nm, who.gr, who.ids[1], who.n,
    coalesce(pn.cnt,0),
    -- ⚠️ بس لو في كنز بيتحقق بسبب دمج أكتر من حساب (مش هيتحقق من أكبر حساب لوحده)
    (who.n>1 and exists(select 1 from cfgItems i where i.need<=coalesce(pn.cnt,0) and i.need>coalesce(ma.mx,0)))
  from who
  left join per_name pn on pn.k=who.name_norm
  left join max_acc ma on ma.k=who.name_norm
  where coalesce(pn.cnt,0)>0
$$;
revoke all on function public.goal_treasure_candidates() from public, anon, authenticated;

-- (v9.575) 3د: داخلية — صف لكل (مخدوم × محطة حققها فعلًا) تُستخدم في اعتماد/رفض/سجل الكنوز في goal_awards.sql.
-- نفس منطق goal_treasure_candidates() أعلاه + ids الكاملة (لازمة لـgoal_award_lookup) + مضروبة (cross join) في
-- محطات app_meta النشطة، وبعدين مفلترة على اللي حققها المخدوم فعلًا (chapters>=need). suspect هنا لكل محطة
-- بمفردها: هل المحطة دي بالذات محتاجة دمج أكتر من حساب (الحساب الأكبر لوحده ملوش كفاية).
create or replace function public.goal_treasure_award_candidates()
returns table(student_key text, student_name text, grade text, profile_id uuid, ids uuid[], accounts int,
              treasure_id text, title text, chapters int, need int, coupons int, suspect boolean)
language sql stable security definer set search_path=public as $$
  with cfg as (select value::jsonb j from app_meta where key='goal_treasures'),
  start as (select coalesce((select (j->>'start')::date from cfg),'1900-01-01'::date) d),
  items as (select v->>'id' tid, v->>'title' ttl, (v->>'need')::int need, coalesce((v->>'coupons')::int,0) coupons
            from cfg, jsonb_array_elements(coalesce(j->'items','[]'::jsonb)) v
            where coalesce((v->>'active')::boolean,false)),
  prof as (select id, name, name_norm, grade, archived_at, created_at from profiles where deleted_at is null),
  who as (select name_norm, (array_agg(name order by (archived_at is null) desc, created_at desc))[1] nm,
            (array_agg(grade order by (archived_at is null) desc, created_at desc))[1] gr,
            array_agg(id order by (archived_at is null) desc, created_at desc) ids, count(*)::int n
          from prof group by name_norm),
  fp as (select r.profile_id, r.book_id, r.chapter_num from results r
         where r.attempt_no=1 and (r.attempted_at at time zone 'Africa/Cairo')::date >= (select d from start)),
  per_acc as (select profile_id, count(*)::int cnt from fp group by profile_id),
  per_name as (select p.name_norm k, count(distinct (f.book_id,f.chapter_num))::int cnt
               from fp f join prof p on p.id=f.profile_id group by p.name_norm),
  max_acc as (select p.name_norm k, max(coalesce(pa.cnt,0))::int mx
              from prof p left join per_acc pa on pa.profile_id=p.id group by p.name_norm)
  select who.name_norm, who.nm, who.gr, who.ids[1], who.ids, who.n,
    items.tid, items.ttl, coalesce(pn.cnt,0), items.need, items.coupons,
    (who.n>1 and items.need>coalesce(ma.mx,0))
  from who
  join per_name pn on pn.k=who.name_norm
  cross join items
  left join max_acc ma on ma.k=who.name_norm
  where coalesce(pn.cnt,0)>=items.need
$$;
revoke all on function public.goal_treasure_award_candidates() from public, anon, authenticated;

-- عام (anon+auth): الحالة النشطة فقط، الكنوز الظاهرة مرتّبة بالاحتياج تصاعديًا — بدون أرقام مخدومين
create or replace function public.get_goal_treasures() returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare t jsonb; items jsonb;
begin
  select value::jsonb into t from public.app_meta where key='goal_treasures';
  if t is null or not coalesce((t->>'active')::boolean,false) then
    return jsonb_build_object('active',false,'start',null,'items','[]'::jsonb);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',x->>'id','title',x->>'title','need',(x->>'need')::int,'coupons',(x->>'coupons')::int) order by (x->>'need')::int),'[]'::jsonb)
    into items from jsonb_array_elements(coalesce(t->'items','[]'::jsonb)) x
    where coalesce((x->>'active')::boolean,false);
  return jsonb_build_object('active',true,'start',t->>'start','items',items);
end $$;
grant execute on function public.get_goal_treasures() to anon, authenticated;

-- owner: كل الصف (المحطات المخفية كمان) + rev
create or replace function public.owner_get_goal_treasures() returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare t jsonb;
begin
  if public.my_role()<>'owner' then raise exception 'not_owner' using errcode='42501'; end if;
  select value::jsonb into t from public.app_meta where key='goal_treasures';
  return coalesce(t,jsonb_build_object('active',false,'start',null,'items','[]'::jsonb)) || jsonb_build_object('rev',coalesce((t->>'rev')::int,0));
end $$;

-- owner: حفظ (rev check أول حاجة، تثبيت id القديم، منع الحذف، توليد id للجديد)
create or replace function public.owner_save_goal_treasures(p_config jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare t jsonb; old_items jsonb; new_items jsonb:='[]'::jsonb; it jsonb;
  old_ids text[]; new_ids text[]; active boolean; start_txt text; start_d date;
  title text; need int; coupons int; iactive boolean; iid text;
begin
  if public.my_role()<>'owner' then raise exception 'not_owner' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('goal_treasures',0));
  select value::jsonb into t from public.app_meta where key='goal_treasures';
  -- رفض الحفظ من فورم قديم — قبل أي كتابة (زي owner_save_goal_missions)
  if (p_config->>'rev') is null or (p_config->>'rev')::int <> coalesce((t->>'rev')::int,0) then
    raise exception 'stale_config' using errcode='P0001';
  end if;
  old_items := coalesce(t->'items','[]'::jsonb);
  select coalesce(array_agg(x->>'id'),'{}') into old_ids from jsonb_array_elements(old_items) x;
  active := coalesce((p_config->>'active')::boolean,false);
  start_txt := nullif(p_config->>'start',''); start_d := start_txt::date;   -- يسمح بـnull لو لسه مفيش بداية
  for it in select * from jsonb_array_elements(coalesce(p_config->'items','[]'::jsonb)) loop
    title := btrim(coalesce(it->>'title','')); need := (it->>'need')::int; coupons := coalesce((it->>'coupons')::int,0);
    iactive := coalesce((it->>'active')::boolean,true); iid := nullif(it->>'id','');
    if title='' or char_length(title)>80 then raise exception 'bad_treasure' using errcode='22023', detail='title'; end if;
    if need is null or need<1 or need>100000 then raise exception 'bad_treasure' using errcode='22023', detail='need'; end if;
    if coupons<0 or coupons>100000 then raise exception 'bad_treasure' using errcode='22023', detail='coupons'; end if;
    if iid is null then iid := gen_random_uuid()::text; end if;   -- id ثابت جديد؛ القديم يفضل زي ما هو (الفورم بيبعته)
    new_items := new_items || jsonb_build_array(jsonb_build_object('id',iid,'title',title,'need',need,'coupons',coupons,'active',iactive));
  end loop;
  select coalesce(array_agg(x->>'id'),'{}') into new_ids from jsonb_array_elements(new_items) x;
  if exists(select 1 from unnest(old_ids) o where not (o = any(new_ids))) then
    raise exception 'cannot_delete_treasure' using errcode='22023';
  end if;
  t := jsonb_build_object('active',active,'start',start_d,'items',new_items,'rev',coalesce((t->>'rev')::int,0)+1);
  insert into public.app_meta(key,value) values('goal_treasures',t::text)
    on conflict (key) do update set value=excluded.value, updated_at=now();
  insert into public.audit_log(action,table_name,row_id,detail)
    values('owner_save_goal_treasures','app_meta','goal_treasures',jsonb_build_object('config',p_config,'email',auth.jwt()->>'email'));
  return t;
end $$;

-- owner: معاينة «مين يستحق كام» — خام فقط (اسم/صف/عدد/علم)؛ حساب الكنوز والإجمالي بيتعمل JS في tools.js
create or replace function public.owner_preview_goal_treasures() returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  if public.my_role()<>'owner' then raise exception 'not_owner' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(c) order by c.chapters desc), '[]'::jsonb) from public.goal_treasure_candidates() c);
end $$;

revoke all on function public.owner_get_goal_treasures() from public, anon;
revoke all on function public.owner_save_goal_treasures(jsonb) from public, anon;
revoke all on function public.owner_preview_goal_treasures() from public, anon;
grant execute on function public.owner_get_goal_treasures() to authenticated;
grant execute on function public.owner_save_goal_treasures(jsonb) to authenticated;
grant execute on function public.owner_preview_goal_treasures() to authenticated;

-- ===== ROLLBACK v9.574 → v9.575 (شيل علامة التعليق وشغّل السطور دي لوحدها) =====
-- drop function if exists public.goal_treasure_award_candidates();
-- (شغّل كمان ROLLBACK v9.574→v9.575 المقابل في goal_awards.sql — يرجّع owner_goal_pending/approve/history/reject2
--  وget_my_goal_awards لشكلهم قبل الكنوز + يفضّل القيد 'treasure' مضاف في مكانه additive بدون ضرر.)
-- صف app_meta (goal_treasures) والاعتمادات/الكوبونات المصروفة يفضلوا محفوظين.

-- ===== ROLLBACK v9.573 → v9.574 (شيل علامة التعليق وشغّل السطور دي لوحدها) =====
-- update public.app_meta set value=(value::jsonb || jsonb_build_object('active',false))::text, updated_at=now() where key='goal_treasures';
-- drop function if exists public.owner_preview_goal_treasures();
-- drop function if exists public.owner_save_goal_treasures(jsonb);
-- drop function if exists public.owner_get_goal_treasures();
-- drop function if exists public.get_goal_treasures();
-- drop function if exists public.goal_treasure_candidates();
-- صف app_meta (goal_treasures) يفضل محفوظ؛ مفيش كوبونات اتصرفت (الصرف لسه مؤجل لـ3د).
