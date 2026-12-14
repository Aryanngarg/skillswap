-- SkillSwap PostgreSQL Schema, Views, RLS, and Atomic RPC Functions

create extension if not exists pgcrypto;

create sequence if not exists public.offer_seq start with 15;
create sequence if not exists public.booking_seq start with 1010;
create sequence if not exists public.ledger_seq start with 11;

-- 1. Members (including hidden 'platform' account for unrefunded late-cancel fees)
create table if not exists public.members (
  id text primary key,
  name text not null unique,
  starting_credits integer not null default 10 check (starting_credits >= 0),
  is_hidden boolean not null default false,
  created_at timestamptz not null default now()
);

-- 2. Skill Offers
create table if not exists public.offers (
  id text primary key,
  title text not null check (length(trim(title)) > 0),
  mentor_id text not null references public.members(id),
  category text not null check (category in ('Coding', 'Music', 'Design', 'Language', 'Academics', 'Data', 'Career')),
  level text not null check (level in ('Beginner', 'Intermediate', 'Advanced')),
  duration_min integer not null check (duration_min in (30, 60)),
  cost integer not null check (cost between 1 and 5),
  seed_rating_sum numeric(6,2) not null default 0,
  seed_rating_count integer not null default 0,
  is_archived boolean not null default false,
  created_at timestamptz not null default now()
);

-- 3. Time Slots
create table if not exists public.slots (
  id text primary key,
  offer_id text not null references public.offers(id) on delete cascade,
  start_at timestamptz not null,
  status text not null default 'Open' check (status in ('Open', 'Booked', 'Past')),
  is_archived boolean not null default false,
  created_at timestamptz not null default now()
);

-- 4. Bookings
create table if not exists public.bookings (
  id text primary key,
  offer_id text not null references public.offers(id),
  slot_id text not null references public.slots(id),
  learner_id text not null references public.members(id),
  start_at timestamptz not null,
  duration_min integer not null check (duration_min in (30, 60)),
  credits integer not null check (credits between 1 and 5),
  status text not null default 'Booked' check (status in ('Booked', 'Completed', 'Cancelled')),
  rating integer check (rating between 1 and 5),
  is_archived boolean not null default false,
  created_at timestamptz not null default now()
);

-- 5. Credit Ledger (single source of truth for balances; balance is never stored)
create table if not exists public.ledger (
  id text primary key,
  member_id text not null references public.members(id),
  entry_type text not null check (entry_type in ('booking', 'refund', 'earning', 'fee')),
  amount integer not null,
  booking_id text references public.bookings(id),
  skill_title text not null,
  is_archived boolean not null default false,
  created_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_offers_mentor_id on public.offers(mentor_id);
create index if not exists idx_slots_offer_start on public.slots(offer_id, start_at);
create index if not exists idx_bookings_learner_status on public.bookings(learner_id, status);
create index if not exists idx_bookings_offer_id on public.bookings(offer_id);
create index if not exists idx_bookings_slot_id on public.bookings(slot_id);
create index if not exists idx_ledger_member_created on public.ledger(member_id, created_at desc);
create index if not exists idx_ledger_booking_id on public.ledger(booking_id);

-- Computed Views (security_invoker = true)
create or replace view public.member_balances
with (security_invoker = true) as
select
  m.id,
  m.name,
  m.starting_credits,
  m.is_hidden,
  (m.starting_credits + coalesce(sum(l.amount), 0))::integer as balance
from public.members m
left join public.ledger l on l.member_id = m.id and l.is_archived = false
group by m.id, m.name, m.starting_credits, m.is_hidden;

create or replace view public.offer_summaries
with (security_invoker = true) as
select
  o.id,
  o.title,
  o.mentor_id,
  m.name as mentor_name,
  o.category,
  o.level,
  o.duration_min,
  o.cost,
  o.created_at,
  (o.seed_rating_count + coalesce(br.rating_count, 0))::integer as rating_count,
  case
    when (o.seed_rating_count + coalesce(br.rating_count, 0)) = 0 then null
    else round((o.seed_rating_sum + coalesce(br.rating_sum, 0)) / (o.seed_rating_count + coalesce(br.rating_count, 0)), 1)
  end as avg_rating,
  coalesce(os.open_slots, 0)::integer as open_slots
from public.offers o
join public.members m on m.id = o.mentor_id
left join (
  select offer_id, count(rating) as rating_count, sum(rating) as rating_sum
  from public.bookings
  where rating is not null and is_archived = false
  group by offer_id
) br on br.offer_id = o.id
left join (
  select offer_id, count(*) as open_slots
  from public.slots
  where status = 'Open'
    and is_archived = false
    and start_at > now()
    and start_at <= now() + interval '7 days'
  group by offer_id
) os on os.offer_id = o.id
where o.is_archived = false;

-- Row-Level Security: anon reads only; all writes go through SECURITY DEFINER RPCs
alter table public.members enable row level security;
alter table public.offers enable row level security;
alter table public.slots enable row level security;
alter table public.bookings enable row level security;
alter table public.ledger enable row level security;

create policy "anon_read_members" on public.members
  for select to anon, authenticated using (true);

create policy "anon_read_offers" on public.offers
  for select to anon, authenticated using (not is_archived);

create policy "anon_read_slots" on public.slots
  for select to anon, authenticated using (not is_archived);

create policy "anon_read_bookings" on public.bookings
  for select to anon, authenticated using (not is_archived);

create policy "anon_read_ledger" on public.ledger
  for select to anon, authenticated using (not is_archived);

grant usage on schema public to anon, authenticated;
grant select on public.members, public.offers, public.slots, public.bookings, public.ledger to anon, authenticated;
grant select on public.member_balances, public.offer_summaries to anon, authenticated;

-- RPC 1: book_slot
create or replace function public.book_slot(
  p_learner_id text,
  p_slot_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_member public.members%rowtype;
  v_slot public.slots%rowtype;
  v_offer public.offers%rowtype;
  v_active_count integer;
  v_balance integer;
  v_booking_id text;
  v_ledger_id text;
  v_new_end timestamptz;
begin
  select * into v_member
  from public.members
  where id = p_learner_id and is_hidden = false
  for update;

  if not found then
    raise exception 'Learner account not found.';
  end if;

  select * into v_slot
  from public.slots
  where id = p_slot_id and is_archived = false
  for update;

  if not found then
    raise exception 'Time slot not found.';
  end if;

  select * into v_offer
  from public.offers
  where id = v_slot.offer_id and is_archived = false
  for update;

  if not found then
    raise exception 'Offer not found.';
  end if;

  if v_offer.mentor_id = p_learner_id then
    raise exception 'You cannot book your own offer.';
  end if;

  if v_slot.status <> 'Open' or v_slot.start_at <= now() then
    raise exception 'Selected slot is already taken or in the past.';
  end if;

  if v_slot.start_at > now() + interval '7 days' then
    raise exception 'Slots can only be booked within the next 7 days.';
  end if;

  select count(*) into v_active_count
  from public.bookings
  where learner_id = p_learner_id
    and status = 'Booked'
    and is_archived = false;

  if v_active_count >= 3 then
    raise exception 'You already have 3 active (Booked) sessions. Cancel or complete one first.';
  end if;

  v_new_end := v_slot.start_at + make_interval(mins => v_offer.duration_min);

  if exists (
    select 1
    from public.bookings b
    where b.learner_id = p_learner_id
      and b.status = 'Booked'
      and b.is_archived = false
      and v_slot.start_at < (b.start_at + make_interval(mins => b.duration_min))
      and v_new_end > b.start_at
  ) then
    raise exception 'Overlapping session detected. You already have a booked session during this time.';
  end if;

  select (v_member.starting_credits + coalesce(sum(amount), 0))::integer into v_balance
  from public.ledger
  where member_id = p_learner_id and is_archived = false;

  if v_balance < v_offer.cost then
    raise exception 'Insufficient credits: this session costs % credits, and your balance is %.', v_offer.cost, v_balance;
  end if;

  v_booking_id := 'BK' || nextval('public.booking_seq')::text;
  v_ledger_id := 'L' || nextval('public.ledger_seq')::text;

  update public.slots
  set status = 'Booked'
  where id = p_slot_id;

  insert into public.bookings (
    id, offer_id, slot_id, learner_id, start_at, duration_min, credits, status, is_archived
  ) values (
    v_booking_id, v_offer.id, p_slot_id, p_learner_id, v_slot.start_at, v_offer.duration_min, v_offer.cost, 'Booked', false
  );

  insert into public.ledger (
    id, member_id, entry_type, amount, booking_id, skill_title, created_at, is_archived
  ) values (
    v_ledger_id, p_learner_id, 'booking', -v_offer.cost, v_booking_id, v_offer.title, now(), false
  );

  return jsonb_build_object(
    'booking_id', v_booking_id,
    'offer_id', v_offer.id,
    'skill_title', v_offer.title,
    'credits_deducted', v_offer.cost,
    'new_balance', v_balance - v_offer.cost
  );
end;
$$;

-- RPC 2: cancel_booking
create or replace function public.cancel_booking(
  p_member_id text,
  p_booking_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking public.bookings%rowtype;
  v_offer public.offers%rowtype;
  v_refund integer;
  v_platform_keep integer;
begin
  select * into v_booking
  from public.bookings
  where id = p_booking_id and is_archived = false
  for update;

  if not found then
    raise exception 'Booking not found.';
  end if;

  if v_booking.learner_id <> p_member_id then
    raise exception 'Only the learner who booked this session can cancel it.';
  end if;

  if v_booking.status <> 'Booked' then
    raise exception 'Only active (Booked) sessions can be cancelled.';
  end if;

  if v_booking.start_at <= now() then
    raise exception 'Cannot cancel a session that has already started.';
  end if;

  perform 1 from public.members where id in (p_member_id, 'platform') for update;

  select * into v_offer from public.offers where id = v_booking.offer_id;

  if (v_booking.start_at - now()) >= interval '2 hours' then
    v_refund := v_booking.credits;
    v_platform_keep := 0;
  else
    v_refund := floor(v_booking.credits / 2.0)::integer;
    v_platform_keep := v_booking.credits - v_refund;
  end if;

  update public.bookings
  set status = 'Cancelled'
  where id = p_booking_id;

  update public.slots
  set status = 'Open'
  where id = v_booking.slot_id
    and is_archived = false
    and start_at > now();

  if v_refund > 0 then
    insert into public.ledger (
      id, member_id, entry_type, amount, booking_id, skill_title, created_at, is_archived
    ) values (
      'L' || nextval('public.ledger_seq')::text,
      p_member_id,
      'refund',
      v_refund,
      p_booking_id,
      v_offer.title,
      now(),
      false
    );
  end if;

  if v_platform_keep > 0 then
    insert into public.ledger (
      id, member_id, entry_type, amount, booking_id, skill_title, created_at, is_archived
    ) values (
      'L' || nextval('public.ledger_seq')::text,
      'platform',
      'fee',
      v_platform_keep,
      p_booking_id,
      v_offer.title || ' (Late Cancel Fee)',
      now(),
      false
    );
  end if;

  return jsonb_build_object(
    'booking_id', p_booking_id,
    'refund', v_refund,
    'platform_fee', v_platform_keep
  );
end;
$$;

-- RPC 3: complete_booking
create or replace function public.complete_booking(
  p_mentor_id text,
  p_booking_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking public.bookings%rowtype;
  v_offer public.offers%rowtype;
begin
  select * into v_booking
  from public.bookings
  where id = p_booking_id and is_archived = false
  for update;

  if not found then
    raise exception 'Booking not found.';
  end if;

  select * into v_offer
  from public.offers
  where id = v_booking.offer_id and is_archived = false;

  if v_offer.mentor_id <> p_mentor_id then
    raise exception 'Only the session mentor can mark this booking completed.';
  end if;

  if v_booking.status <> 'Booked' then
    raise exception 'Only Booked sessions can be marked completed.';
  end if;

  if now() < v_booking.start_at then
    raise exception 'Cannot mark completed before the session start time.';
  end if;

  perform 1 from public.members where id = p_mentor_id for update;

  update public.bookings
  set status = 'Completed'
  where id = p_booking_id;

  insert into public.ledger (
    id, member_id, entry_type, amount, booking_id, skill_title, created_at, is_archived
  ) values (
    'L' || nextval('public.ledger_seq')::text,
    p_mentor_id,
    'earning',
    v_booking.credits,
    p_booking_id,
    v_offer.title,
    now(),
    false
  );

  return jsonb_build_object(
    'booking_id', p_booking_id,
    'earned', v_booking.credits
  );
end;
$$;

-- RPC 4: rate_booking
create or replace function public.rate_booking(
  p_learner_id text,
  p_booking_id text,
  p_rating integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking public.bookings%rowtype;
begin
  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'Rating must be an integer between 1 and 5.';
  end if;

  select * into v_booking
  from public.bookings
  where id = p_booking_id and is_archived = false
  for update;

  if not found then
    raise exception 'Booking not found.';
  end if;

  if v_booking.learner_id <> p_learner_id then
    raise exception 'Only the learner who attended can rate this session.';
  end if;

  if v_booking.status <> 'Completed' then
    raise exception 'Only Completed sessions can be rated.';
  end if;

  if v_booking.rating is not null then
    raise exception 'This session has already been rated.';
  end if;

  update public.bookings
  set rating = p_rating
  where id = p_booking_id;

  return jsonb_build_object(
    'booking_id', p_booking_id,
    'rating', p_rating
  );
end;
$$;

-- RPC 5: create_offer
create or replace function public.create_offer(
  p_mentor_id text,
  p_title text,
  p_category text,
  p_level text,
  p_duration_min integer,
  p_cost integer,
  p_slot_starts timestamptz[]
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_offer_id text;
  v_slot_ts timestamptz;
  v_idx integer := 0;
begin
  if not exists (select 1 from public.members where id = p_mentor_id and is_hidden = false) then
    raise exception 'Valid mentor account required.';
  end if;

  if p_title is null or length(trim(p_title)) = 0 then
    raise exception 'Skill title cannot be empty.';
  end if;

  if p_category not in ('Coding', 'Music', 'Design', 'Language', 'Academics', 'Data', 'Career') then
    raise exception 'Invalid category.';
  end if;

  if p_level not in ('Beginner', 'Intermediate', 'Advanced') then
    raise exception 'Invalid level.';
  end if;

  if p_duration_min not in (30, 60) then
    raise exception 'Duration must be 30 or 60 minutes.';
  end if;

  if p_cost is null or p_cost < 1 or p_cost > 5 then
    raise exception 'Credit cost must be between 1 and 5.';
  end if;

  if p_slot_starts is null or coalesce(array_length(p_slot_starts, 1), 0) = 0 then
    raise exception 'At least one time slot within the next 7 days is required.';
  end if;

  foreach v_slot_ts in array p_slot_starts loop
    if v_slot_ts is null or v_slot_ts <= now() or v_slot_ts > now() + interval '7 days' then
      raise exception 'Every slot must be in the future and within the next 7 days.';
    end if;
  end loop;

  v_offer_id := 'o' || nextval('public.offer_seq')::text;

  insert into public.offers (
    id, title, mentor_id, category, level, duration_min, cost, seed_rating_sum, seed_rating_count, is_archived
  ) values (
    v_offer_id, trim(p_title), p_mentor_id, p_category, p_level, p_duration_min, p_cost, 0, 0, false
  );

  foreach v_slot_ts in array p_slot_starts loop
    insert into public.slots (id, offer_id, start_at, status, is_archived)
    values (v_offer_id || '-' || v_idx::text, v_offer_id, v_slot_ts, 'Open', false);
    v_idx := v_idx + 1;
  end loop;

  return jsonb_build_object(
    'offer_id', v_offer_id,
    'slots_created', v_idx
  );
end;
$$;

-- RPC 6: reset_demo (non-destructive archival + upsert of seed state)
create or replace function public.reset_demo()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := now();
begin
  update public.ledger set is_archived = true where is_archived = false;
  update public.bookings set is_archived = true where is_archived = false;
  update public.slots set is_archived = true where is_archived = false;
  update public.offers set is_archived = true where is_archived = false;

  insert into public.members (id, name, starting_credits, is_hidden) values
    ('m1', 'Ishant Tiwari', 10, false),
    ('m2', 'Shah Aazib', 10, false),
    ('m3', 'Jatin Marothiya', 10, false),
    ('m4', 'Tanisha', 10, false),
    ('m5', 'Soham Rakhonde', 10, false),
    ('m6', 'Ritwik Raj', 10, false),
    ('platform', 'Platform', 0, true)
  on conflict (id) do update set
    name = excluded.name,
    starting_credits = excluded.starting_credits,
    is_hidden = excluded.is_hidden;

  insert into public.offers (id, title, mentor_id, category, level, duration_min, cost, seed_rating_sum, seed_rating_count, is_archived) values
    ('o1', 'Python Basics', 'm1', 'Coding', 'Beginner', 60, 3, 14, 3, false),
    ('o2', 'Guitar Chords', 'm2', 'Music', 'Beginner', 60, 3, 9, 2, false),
    ('o3', 'Figma Essentials', 'm3', 'Design', 'Beginner', 30, 2, 4, 1, false),
    ('o4', 'Spoken Spanish', 'm4', 'Language', 'Beginner', 30, 1, 4, 1, false),
    ('o5', 'Calculus Doubts', 'm5', 'Academics', 'Intermediate', 60, 4, 13, 3, false),
    ('o6', 'React Projects', 'm1', 'Coding', 'Advanced', 60, 5, 5, 1, false),
    ('o7', 'Keyboard Melodies', 'm2', 'Music', 'Intermediate', 30, 2, 7, 2, false),
    ('o8', 'Poster Design', 'm3', 'Design', 'Intermediate', 60, 3, 0, 0, false),
    ('o9', 'Public Speaking', 'm4', 'Language', 'Intermediate', 60, 2, 5, 1, false),
    ('o10', 'Physics Mechanics', 'm5', 'Academics', 'Advanced', 60, 5, 4, 1, false),
    ('o11', 'Git and GitHub', 'm2', 'Coding', 'Beginner', 30, 1, 9, 2, false),
    ('o12', 'French for Travel', 'm5', 'Language', 'Beginner', 30, 2, 3, 1, false),
    ('o13', 'Excel for Beginners', 'm6', 'Academics', 'Beginner', 60, 2, 9, 2, false),
    ('o14', 'Video Editing', 'm6', 'Design', 'Advanced', 60, 4, 14, 3, false)
  on conflict (id) do update set
    title = excluded.title,
    mentor_id = excluded.mentor_id,
    category = excluded.category,
    level = excluded.level,
    duration_min = excluded.duration_min,
    cost = excluded.cost,
    seed_rating_sum = excluded.seed_rating_sum,
    seed_rating_count = excluded.seed_rating_count,
    is_archived = false;

  insert into public.slots (id, offer_id, start_at, status, is_archived) values
    ('o1-0', 'o1', v_now + interval '1 day', 'Open', false),
    ('o1-1', 'o1', v_now + interval '3 days', 'Open', false),
    ('o1-2', 'o1', v_now + interval '5 days', 'Open', false),
    ('o2-0', 'o2', v_now + interval '1 day', 'Open', false),
    ('o2-1', 'o2', v_now + interval '3 days', 'Open', false),
    ('o2-2', 'o2', v_now + interval '5 days', 'Open', false),
    ('o3-0', 'o3', v_now + interval '1 day 4 hours', 'Open', false),
    ('o3-1', 'o3', v_now + interval '3 days 4 hours', 'Open', false),
    ('o3-2', 'o3', v_now + interval '5 days 4 hours', 'Open', false),
    ('o4-0', 'o4', v_now + interval '1 day 6 hours', 'Open', false),
    ('o4-1', 'o4', v_now + interval '3 days 6 hours', 'Open', false),
    ('o4-2', 'o4', v_now + interval '5 days 6 hours', 'Open', false),
    ('o5-0', 'o5', v_now + interval '1 day 8 hours', 'Open', false),
    ('o5-1', 'o5', v_now + interval '3 days 8 hours', 'Open', false),
    ('o5-2', 'o5', v_now + interval '5 days 8 hours', 'Open', false),
    ('o6-0', 'o6', v_now + interval '1 day 10 hours', 'Open', false),
    ('o6-1', 'o6', v_now + interval '3 days 10 hours', 'Open', false),
    ('o6-2', 'o6', v_now + interval '5 days 10 hours', 'Open', false),
    ('o7-0', 'o7', v_now + interval '1 day 12 hours', 'Open', false),
    ('o7-1', 'o7', v_now + interval '3 days 12 hours', 'Open', false),
    ('o7-2', 'o7', v_now + interval '5 days 12 hours', 'Open', false),
    ('o8-0', 'o8', v_now + interval '1 day 14 hours', 'Open', false),
    ('o8-1', 'o8', v_now + interval '3 days 14 hours', 'Open', false),
    ('o8-2', 'o8', v_now + interval '5 days 14 hours', 'Open', false),
    ('o9-0', 'o9', v_now + interval '1 day 16 hours', 'Open', false),
    ('o9-1', 'o9', v_now + interval '3 days 16 hours', 'Open', false),
    ('o9-2', 'o9', v_now + interval '5 days 16 hours', 'Open', false),
    ('o10-0', 'o10', v_now + interval '1 day 18 hours', 'Open', false),
    ('o10-1', 'o10', v_now + interval '3 days 18 hours', 'Open', false),
    ('o10-2', 'o10', v_now + interval '5 days 18 hours', 'Open', false),
    ('o11-0', 'o11', v_now + interval '1 day 20 hours', 'Open', false),
    ('o11-1', 'o11', v_now + interval '3 days 20 hours', 'Open', false),
    ('o11-2', 'o11', v_now + interval '5 days 20 hours', 'Open', false),
    ('o13-0', 'o13', v_now + interval '1 day 22 hours', 'Open', false),
    ('o13-1', 'o13', v_now + interval '3 days 22 hours', 'Open', false),
    ('o13-2', 'o13', v_now + interval '5 days 22 hours', 'Open', false),
    ('o14-0', 'o14', v_now + interval '2 days', 'Open', false),
    ('o14-1', 'o14', v_now + interval '4 days', 'Open', false),
    ('o14-2', 'o14', v_now + interval '6 days', 'Open', false),
    ('t1', 'o2', v_now + interval '5 hours', 'Booked', false),
    ('t2', 'o1', v_now + interval '1 hour', 'Booked', false),
    ('t3', 'o11', v_now - interval '1 hour', 'Booked', false),
    ('t4', 'o3', v_now + interval '1 day 6 hours', 'Booked', false),
    ('t5', 'o7', v_now + interval '2 days 6 hours', 'Booked', false),
    ('t6', 'o9', v_now - interval '2 days', 'Booked', false),
    ('t7', 'o12', v_now + interval '4 days 4 hours', 'Booked', false),
    ('t9', 'o12', v_now + interval '4 days 6 hours', 'Booked', false),
    ('t10', 'o12', v_now + interval '4 days 8 hours', 'Booked', false),
    ('t8', 'o4', v_now - interval '3 hours', 'Past', false)
  on conflict (id) do update set
    offer_id = excluded.offer_id,
    start_at = excluded.start_at,
    status = excluded.status,
    is_archived = false;

  insert into public.bookings (id, offer_id, slot_id, learner_id, start_at, duration_min, credits, status, rating, is_archived) values
    ('BK1001', 'o2', 't1', 'm3', v_now + interval '5 hours', 60, 3, 'Booked', null, false),
    ('BK1002', 'o1', 't2', 'm3', v_now + interval '1 hour', 60, 3, 'Booked', null, false),
    ('BK1003', 'o11', 't3', 'm4', v_now - interval '1 hour', 30, 1, 'Booked', null, false),
    ('BK1004', 'o3', 't4', 'm4', v_now + interval '1 day 6 hours', 30, 2, 'Booked', null, false),
    ('BK1005', 'o7', 't5', 'm4', v_now + interval '2 days 6 hours', 30, 2, 'Booked', null, false),
    ('BK1006', 'o9', 't6', 'm5', v_now - interval '2 days', 60, 2, 'Completed', null, false),
    ('BK1007', 'o12', 't7', 'm2', v_now + interval '4 days 4 hours', 30, 2, 'Booked', null, false),
    ('BK1008', 'o12', 't9', 'm6', v_now + interval '4 days 6 hours', 30, 2, 'Booked', null, false),
    ('BK1009', 'o12', 't10', 'm2', v_now + interval '4 days 8 hours', 30, 2, 'Booked', null, false)
  on conflict (id) do update set
    offer_id = excluded.offer_id,
    slot_id = excluded.slot_id,
    learner_id = excluded.learner_id,
    start_at = excluded.start_at,
    duration_min = excluded.duration_min,
    credits = excluded.credits,
    status = excluded.status,
    rating = excluded.rating,
    is_archived = false;

  insert into public.ledger (id, member_id, entry_type, amount, booking_id, skill_title, created_at, is_archived) values
    ('L1', 'm3', 'booking', -3, 'BK1001', 'Guitar Chords', v_now - interval '3 days', false),
    ('L2', 'm3', 'booking', -3, 'BK1002', 'Python Basics', v_now - interval '3 days', false),
    ('L3', 'm4', 'booking', -1, 'BK1003', 'Git and GitHub', v_now - interval '3 days', false),
    ('L4', 'm4', 'booking', -2, 'BK1004', 'Figma Essentials', v_now - interval '3 days', false),
    ('L5', 'm4', 'booking', -2, 'BK1005', 'Keyboard Melodies', v_now - interval '3 days', false),
    ('L6', 'm5', 'booking', -2, 'BK1006', 'Public Speaking', v_now - interval '3 days', false),
    ('L7', 'm4', 'earning', 2, 'BK1006', 'Public Speaking', v_now - interval '2 days' + interval '2 hours', false),
    ('L8', 'm2', 'booking', -2, 'BK1007', 'French for Travel', v_now - interval '3 days', false),
    ('L9', 'm6', 'booking', -2, 'BK1008', 'French for Travel', v_now - interval '3 days', false),
    ('L10', 'm2', 'booking', -2, 'BK1009', 'French for Travel', v_now - interval '3 days', false)
  on conflict (id) do update set
    member_id = excluded.member_id,
    entry_type = excluded.entry_type,
    amount = excluded.amount,
    booking_id = excluded.booking_id,
    skill_title = excluded.skill_title,
    created_at = excluded.created_at,
    is_archived = false;

  return jsonb_build_object('status', 'ok', 'reset_at', v_now);
end;
$$;

grant execute on function public.book_slot(text, text) to anon, authenticated;
grant execute on function public.cancel_booking(text, text) to anon, authenticated;
grant execute on function public.complete_booking(text, text) to anon, authenticated;
grant execute on function public.rate_booking(text, text, integer) to anon, authenticated;
grant execute on function public.create_offer(text, text, text, text, integer, integer, timestamptz[]) to anon, authenticated;
grant execute on function public.reset_demo() to anon, authenticated;

notify pgrst, 'reload schema';
