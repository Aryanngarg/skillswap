-- SkillSwap Seed Data (from SkillSwap_dataset.csv, all timestamps relative to now())

begin;

delete from public.ledger;
delete from public.bookings;
delete from public.slots;
delete from public.offers;
delete from public.members;

select setval('public.offer_seq', 14, true);
select setval('public.booking_seq', 1009, true);
select setval('public.ledger_seq', 10, true);

-- Members (+ hidden Platform account for unrefunded late-cancellation credits)
insert into public.members (id, name, starting_credits, is_hidden) values
  ('m1', 'Ishant Tiwari', 10, false),
  ('m2', 'Shah Aazib', 10, false),
  ('m3', 'Jatin Marothiya', 10, false),
  ('m4', 'Tanisha', 10, false),
  ('m5', 'Soham Rakhonde', 10, false),
  ('m6', 'Ritwik Raj', 10, false),
  ('platform', 'Platform', 0, true);

-- 14 Offers
insert into public.offers (id, title, mentor_id, category, level, duration_min, cost, seed_rating_sum, seed_rating_count) values
  ('o1', 'Python Basics', 'm1', 'Coding', 'Beginner', 60, 3, 14, 3),
  ('o2', 'Guitar Chords', 'm2', 'Music', 'Beginner', 60, 3, 9, 2),
  ('o3', 'Figma Essentials', 'm3', 'Design', 'Beginner', 30, 2, 4, 1),
  ('o4', 'Spoken Spanish', 'm4', 'Language', 'Beginner', 30, 1, 4, 1),
  ('o5', 'Calculus Doubts', 'm5', 'Academics', 'Intermediate', 60, 4, 13, 3),
  ('o6', 'React Projects', 'm1', 'Coding', 'Advanced', 60, 5, 5, 1),
  ('o7', 'Keyboard Melodies', 'm2', 'Music', 'Intermediate', 30, 2, 7, 2),
  ('o8', 'Poster Design', 'm3', 'Design', 'Intermediate', 60, 3, 0, 0),
  ('o9', 'Public Speaking', 'm4', 'Language', 'Intermediate', 60, 2, 5, 1),
  ('o10', 'Physics Mechanics', 'm5', 'Academics', 'Advanced', 60, 5, 4, 1),
  ('o11', 'Git and GitHub', 'm2', 'Coding', 'Beginner', 30, 1, 9, 2),
  ('o12', 'French for Travel', 'm5', 'Language', 'Beginner', 30, 2, 3, 1),
  ('o13', 'Excel for Beginners', 'm6', 'Academics', 'Beginner', 60, 2, 9, 2),
  ('o14', 'Video Editing', 'm6', 'Design', 'Advanced', 60, 4, 14, 3);

-- 49 Time Slots (preserving exact gaps relative to now())
insert into public.slots (id, offer_id, start_at, status) values
  ('o1-0', 'o1', now() + interval '1 day', 'Open'),
  ('o1-1', 'o1', now() + interval '3 days', 'Open'),
  ('o1-2', 'o1', now() + interval '5 days', 'Open'),
  ('o2-0', 'o2', now() + interval '1 day', 'Open'),
  ('o2-1', 'o2', now() + interval '3 days', 'Open'),
  ('o2-2', 'o2', now() + interval '5 days', 'Open'),
  ('o3-0', 'o3', now() + interval '1 day 4 hours', 'Open'),
  ('o3-1', 'o3', now() + interval '3 days 4 hours', 'Open'),
  ('o3-2', 'o3', now() + interval '5 days 4 hours', 'Open'),
  ('o4-0', 'o4', now() + interval '1 day 6 hours', 'Open'),
  ('o4-1', 'o4', now() + interval '3 days 6 hours', 'Open'),
  ('o4-2', 'o4', now() + interval '5 days 6 hours', 'Open'),
  ('o5-0', 'o5', now() + interval '1 day 8 hours', 'Open'),
  ('o5-1', 'o5', now() + interval '3 days 8 hours', 'Open'),
  ('o5-2', 'o5', now() + interval '5 days 8 hours', 'Open'),
  ('o6-0', 'o6', now() + interval '1 day 10 hours', 'Open'),
  ('o6-1', 'o6', now() + interval '3 days 10 hours', 'Open'),
  ('o6-2', 'o6', now() + interval '5 days 10 hours', 'Open'),
  ('o7-0', 'o7', now() + interval '1 day 12 hours', 'Open'),
  ('o7-1', 'o7', now() + interval '3 days 12 hours', 'Open'),
  ('o7-2', 'o7', now() + interval '5 days 12 hours', 'Open'),
  ('o8-0', 'o8', now() + interval '1 day 14 hours', 'Open'),
  ('o8-1', 'o8', now() + interval '3 days 14 hours', 'Open'),
  ('o8-2', 'o8', now() + interval '5 days 14 hours', 'Open'),
  ('o9-0', 'o9', now() + interval '1 day 16 hours', 'Open'),
  ('o9-1', 'o9', now() + interval '3 days 16 hours', 'Open'),
  ('o9-2', 'o9', now() + interval '5 days 16 hours', 'Open'),
  ('o10-0', 'o10', now() + interval '1 day 18 hours', 'Open'),
  ('o10-1', 'o10', now() + interval '3 days 18 hours', 'Open'),
  ('o10-2', 'o10', now() + interval '5 days 18 hours', 'Open'),
  ('o11-0', 'o11', now() + interval '1 day 20 hours', 'Open'),
  ('o11-1', 'o11', now() + interval '3 days 20 hours', 'Open'),
  ('o11-2', 'o11', now() + interval '5 days 20 hours', 'Open'),
  ('o13-0', 'o13', now() + interval '1 day 22 hours', 'Open'),
  ('o13-1', 'o13', now() + interval '3 days 22 hours', 'Open'),
  ('o13-2', 'o13', now() + interval '5 days 22 hours', 'Open'),
  ('o14-0', 'o14', now() + interval '2 days', 'Open'),
  ('o14-1', 'o14', now() + interval '4 days', 'Open'),
  ('o14-2', 'o14', now() + interval '6 days', 'Open'),
  ('t1', 'o2', now() + interval '5 hours', 'Booked'),
  ('t2', 'o1', now() + interval '1 hour', 'Booked'),
  ('t3', 'o11', now() - interval '1 hour', 'Booked'),
  ('t4', 'o3', now() + interval '1 day 6 hours', 'Booked'),
  ('t5', 'o7', now() + interval '2 days 6 hours', 'Booked'),
  ('t6', 'o9', now() - interval '2 days', 'Booked'),
  ('t7', 'o12', now() + interval '4 days 4 hours', 'Booked'),
  ('t9', 'o12', now() + interval '4 days 6 hours', 'Booked'),
  ('t10', 'o12', now() + interval '4 days 8 hours', 'Booked'),
  ('t8', 'o4', now() - interval '3 hours', 'Past');

-- 9 Bookings
insert into public.bookings (id, offer_id, slot_id, learner_id, start_at, duration_min, credits, status, rating) values
  ('BK1001', 'o2', 't1', 'm3', now() + interval '5 hours', 60, 3, 'Booked', null),
  ('BK1002', 'o1', 't2', 'm3', now() + interval '1 hour', 60, 3, 'Booked', null),
  ('BK1003', 'o11', 't3', 'm4', now() - interval '1 hour', 30, 1, 'Booked', null),
  ('BK1004', 'o3', 't4', 'm4', now() + interval '1 day 6 hours', 30, 2, 'Booked', null),
  ('BK1005', 'o7', 't5', 'm4', now() + interval '2 days 6 hours', 30, 2, 'Booked', null),
  ('BK1006', 'o9', 't6', 'm5', now() - interval '2 days', 60, 2, 'Completed', null),
  ('BK1007', 'o12', 't7', 'm2', now() + interval '4 days 4 hours', 30, 2, 'Booked', null),
  ('BK1008', 'o12', 't9', 'm6', now() + interval '4 days 6 hours', 30, 2, 'Booked', null),
  ('BK1009', 'o12', 't10', 'm2', now() + interval '4 days 8 hours', 30, 2, 'Booked', null);

-- 10 Credit Ledger Entries
insert into public.ledger (id, member_id, entry_type, amount, booking_id, skill_title, created_at) values
  ('L1', 'm3', 'booking', -3, 'BK1001', 'Guitar Chords', now() - interval '3 days'),
  ('L2', 'm3', 'booking', -3, 'BK1002', 'Python Basics', now() - interval '3 days'),
  ('L3', 'm4', 'booking', -1, 'BK1003', 'Git and GitHub', now() - interval '3 days'),
  ('L4', 'm4', 'booking', -2, 'BK1004', 'Figma Essentials', now() - interval '3 days'),
  ('L5', 'm4', 'booking', -2, 'BK1005', 'Keyboard Melodies', now() - interval '3 days'),
  ('L6', 'm5', 'booking', -2, 'BK1006', 'Public Speaking', now() - interval '3 days'),
  ('L7', 'm4', 'earning', 2, 'BK1006', 'Public Speaking', now() - interval '2 days' + interval '2 hours'),
  ('L8', 'm2', 'booking', -2, 'BK1007', 'French for Travel', now() - interval '3 days'),
  ('L9', 'm6', 'booking', -2, 'BK1008', 'French for Travel', now() - interval '3 days'),
  ('L10', 'm2', 'booking', -2, 'BK1009', 'French for Travel', now() - interval '3 days');

commit;
