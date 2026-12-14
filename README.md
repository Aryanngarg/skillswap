# SkillSwap

**Ramanand Garg | Enrolment ID: 2601040066**

- **Live Public App (Netlify):** https://skillswap-2601040066.netlify.app
- **GitHub Repository:** `git@github.com:Aryanngarg/skillswap.git`

A peer-to-peer student skill exchange built with plain HTML, Tailwind CSS (CDN), vanilla JavaScript, and Supabase PostgreSQL. Students teach and learn 30/60-minute sessions using time credits instead of money.

---

## Files

- `index.html` — Mobile-first Lime & Ink UI (Welcome, Marketplace, Skill Detail modal, Wallet, My Sessions, Mentor Desk, Confirmation modal)
- `config.js` — Public Supabase project URL and `anon` key only (no `service_role` key)
- `api.js` — Supabase REST reads and RPC wrappers (`book_slot`, `cancel_booking`, `complete_booking`, `rate_booking`, `create_offer`, `reset_demo`)
- `app.js` — UI state, search/filter/sort, 3D hover/step effects, modal flows, and full refresh after every action and member switch
- `images/*.svg` — Original 3D and category SVG illustrations
- `schema.sql` — Tables (`members`, `offers`, `slots`, `bookings`, `ledger`), computed views (`member_balances`, `offer_summaries`), RLS policies, and `SECURITY DEFINER` RPCs
- `seed.sql` — Relative `now()` seed script loaded from `SkillSwap_dataset.csv`
- `ledger.csv` — Exported verified credit ledger snapshot
- `netlify.toml` — Netlify static publish config (`publish = "."`)

---

## Setup & Local Run

1. **Database (Supabase)**
   - Project URL: `https://wzfynmdiyuhjwpfsjpua.supabase.co`
   - To recreate from scratch in any Supabase project, run `schema.sql` followed by `seed.sql` in the Supabase SQL Editor.
   - Ensure `config.js` contains your project's `supabaseUrl` and `supabaseAnonKey`.
2. **Run Locally**
   ```bash
   python3 -m http.server 4173 --directory /Users/ramanandgarg/Desktop/SkillSwap
   ```
   Open **http://localhost:4173**.

---

## Vercel / Netlify Deployment (Public, No Sign-In)

This is a zero-build static site (`index.html`, `config.js`, `api.js`, `app.js`).

### Option A: Vercel
1. Deploy via CLI from the project folder:
   ```bash
   npx vercel --prod
   ```
   When prompted: Framework Preset = **Other**, Build Command = *(none)*, Output Directory = `.`.
2. Verify **Deployment Protection** is disabled for Production (`Project Settings → Deployment Protection → Vercel Authentication: Disabled` or `Only Preview Deployments`) so the production URL is publicly accessible without sign-in.

### Option B: Netlify
1. Deploy via CLI:
   ```bash
   npx netlify-cli deploy --prod --dir=.
   ```
   Or drag-and-drop the project folder at [app.netlify.com/drop](https://app.netlify.com/drop).
2. Ensure **Visitor Access / Password Protection** is set to **Public** (no password or team SSO required).

---

## Completed Features

1. **Header & Identity**: Displays `Ramanand Garg | Enrolment ID: 2601040066`, member switcher (6 students from CSV), live credit balance, active-session count badge, and `Reset Demo` with confirmation dialog.
2. **Marketplace**: 14 seeded offers showing title, mentor, category, level, duration, credit cost, live average rating, and open slot count. Live search (title/mentor), category filter, level filter, and sort (`Rating: High to Low`, `Cost: Low to High`, `Cost: High to Low`) all compose together. `Fully Booked` offers cannot be booked.
3. **Wallet**: Every student starts with 10 credits. Balance is computed dynamically (`10 + sum(ledger)`) via the `member_balances` SQL view and is never stored as a column. Displays date, type (`booking`, `refund`, `earning`), related session, and signed amount.
4. **Atomic Booking (`book_slot`)**: Enforces 7-day slot window, single learner per slot, blocks low credits, taken/past slots, 3 active (`Booked`) cap, time overlaps, and own offers inside Postgres with `FOR UPDATE` row locks and database `now()`. Deducts credits immediately and displays the unique booking ID (`BK...`).
5. **My Sessions (`cancel_booking`, `rate_booking`)**: Lists booking ID, skill, mentor, time, credits, and status. Cancels only if `Booked` and unstarted: full refund if `>= 2 hours` remain, otherwise `floor(cost / 2)` with the unrefunded portion credited to the hidden `Platform` account (`platform`). Reopens future slots on cancellation. Supports one-time 1–5 rating after `Completed`, updating the offer's live average rating.
6. **Mentor Desk (`create_offer`, `complete_booking`)**: Validates offer creation (non-empty title, category, level, 30/60 min, cost 1–5, at least one slot within next 7 days). Lists mentor bookings sorted by start time. Allows marking `Completed` only when `Booked` and `now() >= start_at`, crediting the mentor immediately.
7. **Security (RLS)**: Row-Level Security enabled on all 5 tables; `anon` has `SELECT` access only, and all mutations run exclusively through `SECURITY DEFINER` RPC functions with fixed `search_path`.

---

## AI Tools Used

- **Antigravity (Google DeepMind / Gemini)** — Schema design, PostgreSQL RPC implementation, UI wiring (`api.js`, `app.js`), and verification.
- **Supabase MCP** — Project provisioning, SQL migrations, seeding, advisor checks, and transactional RPC verification.

---

## Known Issues

- **Browser end-to-end test**: The automated browser UI verification subagent was cancelled mid-run by user action; live Netlify public HTTP asset serving (`200` on `/`, HTML/JS/SVGs), JS syntax (`node --check`), live Supabase REST reads + `reset_demo` RPC + RLS write rejection (`401`), and all 12 PostgreSQL `anon` RPC test cases were verified directly.
