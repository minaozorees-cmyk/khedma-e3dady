-- v9.567: «أهدافي» 2ب — اعتماد مهمة القراءة المتتالية. شغّل بعد goal_missions.sql. آمن للتكرار.
-- v9.569: إضافات فقط (zero لمس لـ goal_candidates/goal_award_of/owner_goal_reject/owner_goal_void) —
--   مهمة «الدرجة الكاملة» (goal_score_candidates) + «إنهاء سفر» (goal_book_candidates + book_chapter_counts)
--   + «التسميع» اليدوي (owner_grant_tasmee) + رفض score/book (owner_goal_reject2، دالة منفصلة بالاسم
--   لتفادي أي تعارض Overload مع owner_goal_reject القديمة) + دمج الثلاثة في owner_goal_pending/history/approve
--   (نفس الاسم/التوقيع، تعديل جسم الدالة فقط — مسار «chapters» بالشكل القديم 100% للتوافق العكسي).
create table if not exists public.goal_awards(
  id uuid primary key default gen_random_uuid(),
  student_key text not null,                       -- profiles.name_norm (نفس مفتاح المحفظة)
  student_name text not null, grade text,
  profile_id uuid references public.profiles(id) on delete set null,
  mission text not null check (mission in ('chapters','score','book','tasmee')),
  period text not null,                            -- بداية الأسبوع yyyy-mm-dd (أو كود السفر لاحقًا)
  status text not null check (status in ('approved','rejected','voided')),
  coupons int not null default 0, chapters int not null default 0, ledger_id uuid,
  created_at timestamptz not null default now(), created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (student_key,mission,period)
);
create unique index if not exists goal_awards_profile_uniq on public.goal_awards(profile_id,mission,period) where profile_id is not null;
alter table public.goal_awards enable row level security;   -- بدون أي policy
revoke all on public.goal_awards from public, anon, authenticated;

-- (v9.575) توسعة القيد لإضافة 'treasure' — بدون لمس العمود نفسه. آمن للتكرار: بيدوّر على القيد الحالي
-- بالاسم مهما كان (مش بالاسم الثابت)، يشيله ويحط نفسه بالقايمة الجديدة — نفس النتيجة لو اتشغّل أكتر من مرة.
do $$
declare cn text;
begin
  select conname into cn from pg_constraint
    where conrelid='public.goal_awards'::regclass and contype='c' and pg_get_constraintdef(oid) ilike '%mission%in%';
  if cn is not null then execute format('alter table public.goal_awards drop constraint %I', cn); end if;
  alter table public.goal_awards add constraint goal_awards_mission_check check (mission in ('chapters','score','book','tasmee','treasure'));
end $$;

-- داخلية: كل من حقق المهمة (يتحسب من جديد كل مرة)
create or replace function public.goal_candidates()
returns table(student_key text, student_name text, grade text, profile_id uuid, ids uuid[], accounts int,
              week date, chapters int, need int, coupons int, suspect boolean, had_stop boolean)
language sql stable security definer set search_path=public as $$
  with cfg as (select value::jsonb j from app_meta where key='goal_missions'),
  vers as (select (v->>'from')::date f, coalesce((v->>'active')::boolean,false) active,
             (v->>'base')::int*coalesce((v->>'mult')::int,1) need, (v->>'coupons')::int coupons, t.ord
           from cfg, jsonb_array_elements(coalesce(j->'missions'->'chapters','[]'::jsonb)) with ordinality t(v,ord)),
  prof as (select id, name, name_norm, grade, archived_at, created_at from profiles where deleted_at is null),
  who as (select name_norm, (array_agg(name order by (archived_at is null) desc, created_at desc))[1] nm,
            (array_agg(grade order by (archived_at is null) desc, created_at desc))[1] gr,
            array_agg(id order by (archived_at is null) desc, created_at desc) ids, count(*)::int n
          from prof group by name_norm),
  fp as (select distinct on (r.profile_id,r.book_id,r.chapter_num) r.profile_id,r.book_id,r.chapter_num,r.attempted_at,r.created_at
         from results r order by r.profile_id,r.book_id,r.chapter_num,r.attempt_no),
  fn as (select distinct on (p.name_norm,f.book_id,f.chapter_num) p.name_norm k,f.book_id,f.chapter_num,f.attempted_at,f.created_at
         from fp f join prof p on p.id=f.profile_id order by p.name_norm,f.book_id,f.chapter_num,f.attempted_at),
  wk as (select k, book_id, chapter_num,
           d - extract(dow from d)::int as w,
           (attempted_at > created_at + interval '15 minutes' or created_at - attempted_at > interval '48 hours') sus
         from (select fn.*, (attempted_at at time zone 'Africa/Cairo')::date d from fn) x),
  isl as (select wk.*, chapter_num - row_number() over (partition by k,w,book_id order by chapter_num) g from wk),
  runs as (select k, w, book_id, g, count(*)::int len, bool_or(sus) sus from isl group by k,w,book_id,g),
  ok as (select r.k, r.w, r.len, r.sus, v.need, v.coupons from runs r
         cross join lateral (select * from vers where f<=r.w order by f desc, ord desc limit 1) v
         where v.active and r.len>=v.need),
  best as (select distinct on (k,w) * from ok order by k,w,sus,len desc)
  select b.k, who.nm, who.gr, who.ids[1], who.ids, who.n, b.w, b.len, b.need, b.coupons, b.sus,
    exists(select 1 from cfg, jsonb_array_elements(coalesce(j->'stops','[]'::jsonb)) s
           where (s->>'from')::date<=b.w+6 and coalesce((s->>'to')::date,'infinity'::date)>=b.w)
  from best b join who on who.name_norm=b.k
$$;

-- داخلية: سطر الاعتماد المطابق (بالاسم أو بالحساب) — بدون لمس (chapters بس، زي ما هي)
create or replace function public.goal_award_of(p_key text, p_ids uuid[], p_week date)
returns public.goal_awards language sql stable security definer set search_path=public as $$
  select a.* from goal_awards a where a.mission='chapters' and a.period=to_char(p_week,'YYYY-MM-DD')
    and (a.student_key=p_key or a.profile_id=any(p_ids))
  order by (a.status='approved') desc limit 1
$$;

-- (v9.569) جديدة: نفس فكرة goal_award_of لكن عامة لأي mission/period (score/book/tasmee)
create or replace function public.goal_award_lookup(p_key text, p_ids uuid[], p_period text, p_mission text)
returns public.goal_awards language sql stable security definer set search_path=public as $$
  select a.* from goal_awards a where a.mission=p_mission and a.period=p_period
    and (a.student_key=p_key or a.profile_id=any(p_ids))
  order by (a.status='approved') desc limit 1
$$;

-- (v9.569) داخلية: مهمة «الدرجة الكاملة» — نفس شكل عمود goal_candidates() بالظبط (week/chapters=العدد المحقق/need/coupons/suspect/had_stop)
create or replace function public.goal_score_candidates()
returns table(student_key text, student_name text, grade text, profile_id uuid, ids uuid[], accounts int,
              week date, chapters int, need int, coupons int, suspect boolean, had_stop boolean)
language sql stable security definer set search_path=public as $$
  with cfg as (select value::jsonb j from app_meta where key='goal_missions'),
  vers as (select (v->>'from')::date f, coalesce((v->>'active')::boolean,false) active,
             (v->>'base')::int*coalesce((v->>'mult')::int,1) need, (v->>'coupons')::int coupons, t.ord
           from cfg, jsonb_array_elements(coalesce(j->'missions'->'score','[]'::jsonb)) with ordinality t(v,ord)),
  prof as (select id, name, name_norm, grade, archived_at, created_at from profiles where deleted_at is null),
  who as (select name_norm, (array_agg(name order by (archived_at is null) desc, created_at desc))[1] nm,
            (array_agg(grade order by (archived_at is null) desc, created_at desc))[1] gr,
            array_agg(id order by (archived_at is null) desc, created_at desc) ids, count(*)::int n
          from prof group by name_norm),
  fr as (select r.profile_id, r.attempted_at, r.created_at from results r where r.attempt_no=1 and r.score=r.total),
  wk as (select p.name_norm k,
           ((fr.attempted_at at time zone 'Africa/Cairo')::date
             - extract(dow from (fr.attempted_at at time zone 'Africa/Cairo')::date)::int) w,
           (fr.attempted_at > fr.created_at + interval '15 minutes' or fr.created_at - fr.attempted_at > interval '48 hours') sus
         from fr join prof p on p.id=fr.profile_id),
  agg as (select k, w, count(*)::int cnt, bool_or(sus) sus from wk group by k,w),
  ok as (select a.k, a.w, a.cnt, a.sus, v.need, v.coupons from agg a
         cross join lateral (select * from vers where f<=a.w order by f desc, ord desc limit 1) v
         where v.active and a.cnt>=v.need)
  select ok.k, who.nm, who.gr, who.ids[1], who.ids, who.n, ok.w, ok.cnt, ok.need, ok.coupons, ok.sus,
    exists(select 1 from cfg, jsonb_array_elements(coalesce(j->'stops','[]'::jsonb)) s
           where (s->>'from')::date<=ok.w+6 and coalesce((s->>'to')::date,'infinity'::date)>=ok.w)
  from ok join who on who.name_norm=ok.k
$$;

-- (v9.569) داخلية: عدد إصحاحات كل سفر من books.data (نفس نمط b.chapters.length في js/books.js) — عامة/قراءة فقط
create or replace function public.book_chapter_counts() returns jsonb
language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_object_agg(b.id, jsonb_array_length(coalesce(b.data->'chapters','[]'::jsonb))),'{}'::jsonb)
  from books b where jsonb_array_length(coalesce(b.data->'chapters','[]'::jsonb))>0
$$;

-- (v9.569) داخلية: مهمة «إنهاء سفر» — لمرة واحدة لكل سفر (الشرط: كل إصحاحات السفر ليها أول محاولة)
create or replace function public.goal_book_candidates()
returns table(student_key text, student_name text, grade text, profile_id uuid, ids uuid[], accounts int,
              book_id text, book_title text, chapters int, need int, coupons int, suspect boolean)
language sql stable security definer set search_path=public as $$
  with cfg as (select value::jsonb j from app_meta where key='goal_missions'),
  today as (select (now() at time zone 'Africa/Cairo')::date d),
  vers as (select (v->>'from')::date f, coalesce((v->>'active')::boolean,false) active,
             (v->>'base')::int*coalesce((v->>'mult')::int,1) need, (v->>'coupons')::int coupons, t.ord
           from cfg, jsonb_array_elements(coalesce(j->'missions'->'book','[]'::jsonb)) with ordinality t(v,ord)),
  -- (v9.571) أحدث نسخة سارية أولًا، وبعدين نفحص active (إيقاف المهمة ما يرجّعش نسخة أقدم)
  cur as (select l.need, l.coupons from (select v.* from vers v, today where v.f<=today.d order by v.f desc, v.ord desc limit 1) l where l.active),
  bk as (select b.id, b.title, jsonb_array_length(coalesce(b.data->'chapters','[]'::jsonb)) n
         from books b where jsonb_array_length(coalesce(b.data->'chapters','[]'::jsonb))>0),
  prof as (select id, name, name_norm, grade, archived_at, created_at from profiles where deleted_at is null),
  who as (select name_norm, (array_agg(name order by (archived_at is null) desc, created_at desc))[1] nm,
            (array_agg(grade order by (archived_at is null) desc, created_at desc))[1] gr,
            array_agg(id order by (archived_at is null) desc, created_at desc) ids, count(*)::int n
          from prof group by name_norm),
  fp as (select distinct on (r.profile_id,r.book_id,r.chapter_num) r.profile_id,r.book_id,r.chapter_num,r.attempted_at,r.created_at
         from results r order by r.profile_id,r.book_id,r.chapter_num,r.attempt_no),
  fn as (select p.name_norm k, f.book_id, count(distinct f.chapter_num)::int got,
           bool_or(f.attempted_at > f.created_at + interval '15 minutes' or f.created_at - f.attempted_at > interval '48 hours') sus
         from fp f join prof p on p.id=f.profile_id group by p.name_norm, f.book_id)
  select fn.k, who.nm, who.gr, who.ids[1], who.ids, who.n, bk.id, bk.title, bk.n, cur.need, cur.coupons, fn.sus
  from fn join bk on bk.id=fn.book_id join who on who.name_norm=fn.k cross join cur
  where fn.got>=bk.n
$$;

-- (v9.570) داخلية: سبب علم ⚠️ (دقائق). ahead = ساعة الجهاز مقدّمة · late = النتيجة اترفعت متأخرة. للعرض فقط — دوال المرشحين زي ما هي.
create or replace function public.goal_suspect_detail(p_ids uuid[], p_mission text, p_period text) returns jsonb
language sql stable security definer set search_path=public as $$
  with fp as (select distinct on (r.profile_id,r.book_id,r.chapter_num) r.book_id,r.chapter_num,r.attempted_at,r.created_at,r.attempt_no,r.score,r.total
              from results r where r.profile_id=any(p_ids) order by r.profile_id,r.book_id,r.chapter_num,r.attempt_no),
  src as (
    select u.attempted_at,u.created_at from (select distinct on (book_id,chapter_num) * from fp order by book_id,chapter_num,attempted_at) u
     where p_mission='chapters'
    union all
    select r.attempted_at,r.created_at from results r where p_mission='score' and r.profile_id=any(p_ids) and r.attempt_no=1 and r.score=r.total
    union all
    select f.attempted_at,f.created_at from fp f where p_mission='book' and f.book_id=p_period),
  x as (select attempted_at-created_at d from src
        where case when p_mission='book' then true else
          to_char((attempted_at at time zone 'Africa/Cairo')::date - extract(dow from (attempted_at at time zone 'Africa/Cairo')::date)::int,'YYYY-MM-DD')=p_period end)
  select jsonb_build_object(
    'ahead', (max(extract(epoch from d)) filter (where d > interval '15 minutes')/60)::int,
    'late',  (max(extract(epoch from -d)) filter (where -d > interval '48 hours')/60)::int)
  from x
$$;

-- (v9.569) جسم الدالة اتعدّل (نفس التوقيع بدون أي أرجيومنت): دمج chapters (زي ما هي بالظبط) + score + book جديدين.
-- كل صف دلوقتي فيه mission + period (نص دايمًا) + week (= period لو أسبوعي، أو period نفسه لو كود سفر — توافق خلفي
-- مع awardsHtml القديمة اللي بتقرا x.week بدون شرط، فمتعملش throw/undefined حتى قبل ما الـSW يحدّث).
create or replace function public.owner_goal_pending() returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  if public.my_role()<>'owner' then raise exception 'not_owner' using errcode='42501'; end if;
  return
    (select coalesce(jsonb_agg(to_jsonb(c)-'ids'
            || jsonb_build_object('mission','chapters','period',to_char(c.week,'YYYY-MM-DD'),
              'skew',case when c.suspect then public.goal_suspect_detail(c.ids,'chapters',to_char(c.week,'YYYY-MM-DD')) end)
            order by c.week desc, c.student_name),'[]'::jsonb)
     from public.goal_candidates() c where (public.goal_award_of(c.student_key,c.ids,c.week)).id is null)
    ||
    (select coalesce(jsonb_agg(to_jsonb(c)-'ids'
            || jsonb_build_object('mission','score','period',to_char(c.week,'YYYY-MM-DD'),
              'skew',case when c.suspect then public.goal_suspect_detail(c.ids,'score',to_char(c.week,'YYYY-MM-DD')) end)
            order by c.week desc, c.student_name),'[]'::jsonb)
     from public.goal_score_candidates() c
     where (public.goal_award_lookup(c.student_key,c.ids,to_char(c.week,'YYYY-MM-DD'),'score')).id is null)
    ||
    (select coalesce(jsonb_agg(to_jsonb(c)-'ids'
            || jsonb_build_object('mission','book','period',c.book_id,'week',c.book_id,
              'skew',case when c.suspect then public.goal_suspect_detail(c.ids,'book',c.book_id) end)
            order by c.student_name),'[]'::jsonb)
     from public.goal_book_candidates() c
     where (public.goal_award_lookup(c.student_key,c.ids,c.book_id,'book')).id is null)
    ||
    -- (v9.575) الكنوز: مفيش skew (مفهوم «المحطة» تراكمي من start، مش مرتبط بأسبوع، فمقياس الالتفاف الزمني
    -- في goal_suspect_detail ما بيتطبقش عليه) — ⚠️ الدمج (accounts>1) بيظهر لوحده في missions.js
    (select coalesce(jsonb_agg(to_jsonb(c)-'ids'
            || jsonb_build_object('mission','treasure','period',c.treasure_id,'week',c.treasure_id)
            order by c.need, c.student_name),'[]'::jsonb)
     from public.goal_treasure_award_candidates() c
     where (public.goal_award_lookup(c.student_key,c.ids,c.treasure_id,'treasure')).id is null);
end $$;

-- (v9.569) إضافة عمود mission للسجل فقط (بدون أي تعديل تاني) + book_title لو السطر خاص بسفر
create or replace function public.owner_goal_history() returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  if public.my_role()<>'owner' then raise exception 'not_owner' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(x),'[]'::jsonb) from (
    select a.id, a.mission, a.student_key, a.student_name, a.grade, a.period as week, a.coupons, a.chapters,
      bk.title as book_title,
      (select x->>'title' from app_meta, jsonb_array_elements(coalesce(value::jsonb->'items','[]'::jsonb)) x
        where key='goal_treasures' and a.mission='treasure' and x->>'id'=a.period) as treasure_title,   -- (v9.575)
      case when a.status='approved' and l.voided_at is not null then 'voided' else a.status end as status,
      l.created_at as approved_at,
      coalesce(l.voided_at, case when a.status='voided' then a.updated_at end) as voided_at   -- (v9.570)
    from goal_awards a left join coupon_ledger l on l.id=a.ledger_id
      left join books bk on a.mission='book' and bk.id=a.period
    order by a.updated_at desc limit 200) x);
end $$;

-- p_items: [{key,week}] (قديم = chapters) أو [{key,mission,period}] (جديد — mission اختياري، افتراضي 'chapters').
-- p_bulk=true يستبعد ⚠️. فرع chapters هنا نفس منطق v9.567 حرفيًا (zero تغيير سلوك).
create or replace function public.owner_goal_approve(p_items jsonb, p_bulk boolean default false) returns jsonb
language plpgsql security definer set search_path=public as $$
declare i jsonb; c record; a public.goal_awards; r jsonb; n int:=0; total int:=0; mission text; period text;
begin
  if public.my_role()<>'owner' then raise exception 'not_owner' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('goal_awards',0));
  for i in select * from jsonb_array_elements(coalesce(p_items,'[]'::jsonb)) loop
    mission := coalesce(i->>'mission','chapters');
    period  := coalesce(i->>'period', i->>'week');
    continue when period is null;
    if mission='book' then
      select * into c from public.goal_book_candidates() g where g.student_key=i->>'key' and g.book_id=period;
      continue when not found;
      continue when p_bulk and c.suspect;
      a := public.goal_award_lookup(c.student_key,c.ids,period,'book');
      continue when a.id is not null and a.status='approved'
        and exists(select 1 from coupon_ledger where id=a.ledger_id and voided_at is null);
      continue when p_bulk and a.id is not null;
      r := public.add_coupons(c.student_key, c.coupons, 'مهمة: إنهاء سفر «'||c.book_title||'»', false);
      if a.id is null then
        insert into goal_awards(student_key,student_name,grade,profile_id,mission,period,status,coupons,chapters,ledger_id)
        values(c.student_key,c.student_name,c.grade,c.profile_id,'book',period,'approved',c.coupons,c.chapters,(r->>'id')::uuid);
      else
        update goal_awards set status='approved',coupons=c.coupons,chapters=c.chapters,ledger_id=(r->>'id')::uuid,updated_at=now() where id=a.id;
      end if;
      insert into audit_log(action,table_name,row_id,detail) values('goal_approve','goal_awards',c.student_key,
        jsonb_build_object('mission','book','book_id',period,'coupons',c.coupons,'ledger',r->>'id','suspect',c.suspect,'email',auth.jwt()->>'email'));
    elsif mission='score' then
      select * into c from public.goal_score_candidates() g where g.student_key=i->>'key' and g.week=period::date;
      continue when not found;
      continue when p_bulk and c.suspect;
      a := public.goal_award_lookup(c.student_key,c.ids,period,'score');
      continue when a.id is not null and a.status='approved'
        and exists(select 1 from coupon_ledger where id=a.ledger_id and voided_at is null);
      continue when p_bulk and a.id is not null;
      r := public.add_coupons(c.student_key, c.coupons, 'مهمة: الدرجة الكاملة – أسبوع '||to_char(period::date,'DD/MM'), false);
      if a.id is null then
        insert into goal_awards(student_key,student_name,grade,profile_id,mission,period,status,coupons,chapters,ledger_id)
        values(c.student_key,c.student_name,c.grade,c.profile_id,'score',period,'approved',c.coupons,c.chapters,(r->>'id')::uuid);
      else
        update goal_awards set status='approved',coupons=c.coupons,chapters=c.chapters,ledger_id=(r->>'id')::uuid,updated_at=now() where id=a.id;
      end if;
      insert into audit_log(action,table_name,row_id,detail) values('goal_approve','goal_awards',c.student_key,
        jsonb_build_object('mission','score','week',period,'coupons',c.coupons,'ledger',r->>'id','suspect',c.suspect,'email',auth.jwt()->>'email'));
    elsif mission='treasure' then   -- (v9.575)
      select * into c from public.goal_treasure_award_candidates() g where g.student_key=i->>'key' and g.treasure_id=period;
      continue when not found;
      continue when p_bulk and c.suspect;
      a := public.goal_award_lookup(c.student_key,c.ids,period,'treasure');
      continue when a.id is not null and a.status='approved'
        and exists(select 1 from coupon_ledger where id=a.ledger_id and voided_at is null);
      continue when p_bulk and a.id is not null;
      r := public.add_coupons(c.student_key, c.coupons, 'كنز: «'||c.title||'»', false);
      if a.id is null then
        insert into goal_awards(student_key,student_name,grade,profile_id,mission,period,status,coupons,chapters,ledger_id)
        values(c.student_key,c.student_name,c.grade,c.profile_id,'treasure',period,'approved',c.coupons,c.chapters,(r->>'id')::uuid);
      else
        update goal_awards set status='approved',coupons=c.coupons,chapters=c.chapters,ledger_id=(r->>'id')::uuid,updated_at=now() where id=a.id;
      end if;
      insert into audit_log(action,table_name,row_id,detail) values('goal_approve','goal_awards',c.student_key,
        jsonb_build_object('mission','treasure','treasure_id',period,'coupons',c.coupons,'ledger',r->>'id','suspect',c.suspect,'email',auth.jwt()->>'email'));
    else   -- 'chapters' (الافتراضي) — نفس منطق v9.567 حرفيًا
      select * into c from public.goal_candidates() g where g.student_key=i->>'key' and g.week=period::date;
      continue when not found;
      continue when p_bulk and c.suspect;
      a := public.goal_award_of(c.student_key,c.ids,period::date);
      continue when a.id is not null and a.status='approved'
        and exists(select 1 from coupon_ledger where id=a.ledger_id and voided_at is null);
      continue when p_bulk and a.id is not null;   -- المرفوض/الملغي يتعاد فردي بس
      r := public.add_coupons(c.student_key, c.coupons,
             'مهمة: '||c.need||' إصحاحات ورا بعض – أسبوع '||to_char(period::date,'DD/MM'), false);
      if a.id is null then
        insert into goal_awards(student_key,student_name,grade,profile_id,mission,period,status,coupons,chapters,ledger_id)
        values(c.student_key,c.student_name,c.grade,c.profile_id,'chapters',to_char(period::date,'YYYY-MM-DD'),'approved',c.coupons,c.chapters,(r->>'id')::uuid);
      else
        update goal_awards set status='approved',coupons=c.coupons,chapters=c.chapters,ledger_id=(r->>'id')::uuid,updated_at=now() where id=a.id;
      end if;
      insert into audit_log(action,table_name,row_id,detail) values('goal_approve','goal_awards',c.student_key,
        jsonb_build_object('week',period,'coupons',c.coupons,'ledger',r->>'id','suspect',c.suspect,'email',auth.jwt()->>'email'));
    end if;
    n:=n+1; total:=total+c.coupons;
  end loop;
  return jsonb_build_object('count',n,'coupons',total);
end $$;

-- (v9.569) جديدة منفصلة بالاسم (zero لمس لـowner_goal_reject القديمة/chapters) — رفض مهمتي score/book فقط
create or replace function public.owner_goal_reject2(p_key text, p_mission text, p_period text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare c record; a public.goal_awards;
begin
  if public.my_role()<>'owner' then raise exception 'not_owner' using errcode='42501'; end if;
  if p_mission not in ('score','book','treasure') then raise exception 'bad_mission' using errcode='22023'; end if;   -- (v9.575) + treasure
  perform pg_advisory_xact_lock(hashtextextended('goal_awards',0));
  if p_mission='book' then
    select * into c from public.goal_book_candidates() g where g.student_key=p_key and g.book_id=p_period;
  elsif p_mission='treasure' then   -- (v9.575)
    select * into c from public.goal_treasure_award_candidates() g where g.student_key=p_key and g.treasure_id=p_period;
  else
    select * into c from public.goal_score_candidates() g where g.student_key=p_key and g.week=p_period::date;
  end if;
  if not found then raise exception 'not_found' using errcode='P0002'; end if;
  a := public.goal_award_lookup(c.student_key,c.ids,p_period,p_mission);
  if a.id is not null then raise exception 'already_handled' using errcode='P0001'; end if;
  insert into goal_awards(student_key,student_name,grade,profile_id,mission,period,status,chapters)
  values(c.student_key,c.student_name,c.grade,c.profile_id,p_mission,p_period,'rejected',c.chapters);
  insert into audit_log(action,table_name,row_id,detail) values('goal_reject','goal_awards',p_key,
    jsonb_build_object('mission',p_mission,'period',p_period,'email',auth.jwt()->>'email'));
  return jsonb_build_object('ok',true);
end $$;

-- (v9.569) منح «التسميع» يدويًا — تعليم مباشر بدون pending/approve (المالك يختار المخدوم بنفسه)
create or replace function public.owner_grant_tasmee(p_profile_id uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare v jsonb; d date := (now() at time zone 'Africa/Cairo')::date; per text; prof record; r jsonb; aw public.goal_awards;
begin
  if public.my_role()<>'owner' then raise exception 'not_owner' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('goal_awards',0));
  select t.x into v from app_meta, jsonb_array_elements(coalesce(value::jsonb->'missions'->'tasmee','[]'::jsonb)) with ordinality t(x,ord)
    where key='goal_missions' and (t.x->>'from')::date<=d order by (t.x->>'from')::date desc, t.ord desc limit 1;
  if v is null or not coalesce((v->>'active')::boolean,false) then raise exception 'mission_inactive' using errcode='P0001'; end if;
  select id, name, name_norm, grade into prof from profiles where id=p_profile_id and deleted_at is null;
  if not found then raise exception 'not_found' using errcode='P0002'; end if;
  per := case when coalesce(v->>'period','week')='once' then 'once' else to_char(d - extract(dow from d)::int,'YYYY-MM-DD') end;
  aw := public.goal_award_lookup(prof.name_norm, array[prof.id], per, 'tasmee');
  if aw.id is not null and aw.status='approved'
     and exists(select 1 from coupon_ledger where id=aw.ledger_id and voided_at is null) then
    raise exception 'already_granted' using errcode='P0001';
  end if;
  r := public.add_coupons(prof.name_norm, (v->>'coupons')::int,
         'مهمة: تسميع'||(case when coalesce(v->>'note','')<>'' then ' — '||(v->>'note') else '' end), false);
  if aw.id is null then
    insert into goal_awards(student_key,student_name,grade,profile_id,mission,period,status,coupons,chapters,ledger_id)
    values(prof.name_norm,prof.name,prof.grade,prof.id,'tasmee',per,'approved',(v->>'coupons')::int,0,(r->>'id')::uuid);
  else
    update goal_awards set status='approved',coupons=(v->>'coupons')::int,ledger_id=(r->>'id')::uuid,updated_at=now() where id=aw.id;
  end if;
  insert into audit_log(action,table_name,row_id,detail) values('goal_grant_tasmee','goal_awards',prof.name_norm,
    jsonb_build_object('period',per,'coupons',(v->>'coupons')::int,'ledger',r->>'id','email',auth.jwt()->>'email'));
  return jsonb_build_object('ok',true,'coupons',(v->>'coupons')::int,'period',per,'name',prof.name,'note',coalesce(v->>'note',''));
end $$;

create or replace function public.owner_goal_reject(p_key text, p_week date) returns jsonb
language plpgsql security definer set search_path=public as $$
declare c record; a public.goal_awards;
begin
  if public.my_role()<>'owner' then raise exception 'not_owner' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('goal_awards',0));
  select * into c from public.goal_candidates() g where g.student_key=p_key and g.week=p_week;
  if not found then raise exception 'not_found' using errcode='P0002'; end if;
  a := public.goal_award_of(c.student_key,c.ids,c.week);
  if a.id is not null then raise exception 'already_handled' using errcode='P0001'; end if;
  insert into goal_awards(student_key,student_name,grade,profile_id,mission,period,status,chapters)
  values(c.student_key,c.student_name,c.grade,c.profile_id,'chapters',to_char(c.week,'YYYY-MM-DD'),'rejected',c.chapters);
  insert into audit_log(action,table_name,row_id,detail) values('goal_reject','goal_awards',p_key,
    jsonb_build_object('week',p_week,'email',auth.jwt()->>'email'));
  return jsonb_build_object('ok',true);
end $$;

create or replace function public.owner_goal_void(p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare a public.goal_awards;
begin
  if public.my_role()<>'owner' then raise exception 'not_owner' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('goal_awards',0));
  select * into a from goal_awards where id=p_id for update;
  if not found or a.status<>'approved' then raise exception 'not_approved' using errcode='P0001'; end if;
  if exists(select 1 from coupon_ledger where id=a.ledger_id and voided_at is null) then
    perform public.void_ledger_entry(a.ledger_id, p_reason);   -- يرفض would_go_negative والعملية كلها ترجع
  end if;
  update goal_awards set status='voided', updated_at=now() where id=p_id;
  insert into audit_log(action,table_name,row_id,detail) values('goal_void','goal_awards',a.student_key,
    jsonb_build_object('week',a.period,'coupons',a.coupons,'email',auth.jwt()->>'email'));
  return jsonb_build_object('ok',true);
end $$;

-- (v9.570) المخدوم: اعتماداته هو فقط (المرفوض لا يظهر). نفس الاسم في أكتر من صف → فاضية (زي my_coupon_balance).
create or replace function public.get_my_goal_awards(p_profile uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare v_key text;
begin
  select name_norm into v_key from public.profiles
    where id=p_profile and auth_uid=auth.uid() and deleted_at is null and archived_at is null;
  if v_key is null then raise exception 'not_your_profile' using errcode='42501'; end if;
  if (select count(distinct grade) from public.profiles where name_norm=v_key and deleted_at is null and archived_at is null)>1 then
    return '[]'::jsonb;
  end if;
  return (select coalesce(jsonb_agg(x),'[]'::jsonb) from (
    select a.mission, a.period, a.coupons, bk.title as book_title,
      (select x->>'title' from app_meta, jsonb_array_elements(coalesce(value::jsonb->'items','[]'::jsonb)) x
        where key='goal_treasures' and a.mission='treasure' and x->>'id'=a.period) as treasure_title,   -- (v9.575)
      case when a.status='voided' or l.voided_at is not null then 'voided' else 'approved' end as status,
      l.created_at as approved_at,
      coalesce(l.voided_at, case when a.status='voided' then a.updated_at end) as voided_at
    from goal_awards a left join coupon_ledger l on l.id=a.ledger_id
      left join books bk on a.mission='book' and bk.id=a.period
    where (a.student_key=v_key or a.profile_id=p_profile) and a.status in ('approved','voided')
    order by a.updated_at desc limit 100) x);
end $$;

revoke all on function public.goal_candidates() from public, anon, authenticated;
-- (v9.570)
revoke all on function public.goal_suspect_detail(uuid[],text,text) from public, anon, authenticated;
revoke all on function public.get_my_goal_awards(uuid) from public, anon;
grant execute on function public.get_my_goal_awards(uuid) to authenticated;
revoke all on function public.goal_award_of(text,uuid[],date) from public, anon, authenticated;
-- (v9.569)
revoke all on function public.goal_award_lookup(text,uuid[],text,text) from public, anon, authenticated;
revoke all on function public.goal_score_candidates() from public, anon, authenticated;
revoke all on function public.goal_book_candidates() from public, anon, authenticated;
revoke all on function public.book_chapter_counts() from public;
grant execute on function public.book_chapter_counts() to anon, authenticated;   -- نفس مستوى حماية جدول books (anon: select)

revoke all on function public.owner_goal_pending(), public.owner_goal_history(), public.owner_goal_approve(jsonb,boolean),
  public.owner_goal_reject(text,date), public.owner_goal_void(uuid,text) from public, anon;
grant execute on function public.owner_goal_pending(), public.owner_goal_history(), public.owner_goal_approve(jsonb,boolean),
  public.owner_goal_reject(text,date), public.owner_goal_void(uuid,text) to authenticated;
-- (v9.569)
revoke all on function public.owner_goal_reject2(text,text,text), public.owner_grant_tasmee(uuid) from public, anon;
grant execute on function public.owner_goal_reject2(text,text,text), public.owner_grant_tasmee(uuid) to authenticated;

-- ===== ROLLBACK (الجدول والكوبونات وكل الاعتمادات التاريخية يفضلوا) =====
-- drop function if exists public.owner_goal_reject2(text,text,text), public.owner_grant_tasmee(uuid),
--   public.goal_book_candidates(), public.goal_score_candidates(), public.book_chapter_counts(), public.goal_award_lookup(text,uuid[],text,text);
-- -- إرجاع owner_goal_pending/owner_goal_history/owner_goal_approve لشكل v9.568 (الصق أجسامهم من هذا الملف في v9.568 وشغّلها):
-- -- (owner_goal_reject و owner_goal_void و goal_candidates و goal_award_of وقتها مكانش لمسهم أصلًا — يفضلوا زي ما هم)
--
-- drop function if exists public.owner_goal_pending(), public.owner_goal_history(), public.owner_goal_approve(jsonb,boolean),
--   public.owner_goal_reject(text,date), public.owner_goal_void(uuid,text), public.goal_award_of(text,uuid[],date), public.goal_candidates();

-- ===== ROLLBACK v9.570 → v9.569 =====
-- 1) الأول: شغّل goal_awards.sql و goal_missions.sql بتوع v9.569 (يرجّعوا أجسام الدوال القديمة).
-- 2) بعدها: drop function if exists public.get_my_goal_awards(uuid), public.goal_suspect_detail(uuid[],text,text);
-- (مفيش جداول ولا أعمدة جديدة؛ الاعتمادات والكوبونات تفضل.)

-- ===== ROLLBACK v9.571 → v9.572 =====
-- شغّل goal_awards.sql بتاع v9.572 (= دوال v9.570). مفيش جداول ولا أعمدة جديدة.

-- ===== ROLLBACK v9.574 → v9.575 =====
-- 1) شغّل goal_awards.sql بتاع v9.574 (يرجّع owner_goal_pending/owner_goal_history/owner_goal_approve/
--    owner_goal_reject2/get_my_goal_awards لشكلهم قبل الكنوز — نفس الأجسام القديمة).
-- 2) شغّل كمان ROLLBACK v9.574→v9.575 المقابل في goal_treasures.sql (drop goal_treasure_award_candidates).
-- 3) القيد: سيبه زي ما هو (additive، 'treasure' مضاف مفيهوش ضرر لو فضل حتى بعد الرجوع).
-- 4) الاعتمادات التاريخية (mission='treasure') والكوبونات المصروفة تفضلوا محفوظين في الجدول والسجل التاريخي.
