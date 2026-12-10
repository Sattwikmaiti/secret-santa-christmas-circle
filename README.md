# Secret Santa — Christmas Circle

A private Secret Santa app with:
- Email + six-character hexadecimal passcode login.
- One cryptographically shuffled 19-person circle: every participant gives once and receives once, with no self-assignment.
- Server-side assignment storage; each participant can reveal only their own recipient.
- A festive wheel with 19 equal slices; its colours, name positions, and spin calculations are generated from the roster count.
- Background Christmas music with play/pause controls.

## Participant list

The current roster contains **19 people** in `backend/participants.json`:

- Prasanna Patil
- Niddhi Sachdeo
- Anup Maloo
- Anand Pawar
- Kunal Khardekar
- Richa Tiwari
- Vishal Kamble
- Diksha Mishra
- Sushant Sharma
- Abhinay Dhakne
- Harshada Mane
- Sattwik Maiti
- Vishal Thakur (200701)
- Neeraj Balwada
- Vishwajit Patil
- Sourabh Mane
- Umang Gupta
- Uday Nagireddi
- Sandeep Rawat

Vaibhav Wakade and Ankit Shah (NBU) are no longer in the draw.

## Architecture

- `frontend/`: static HTML/CSS/JS; deploy to Vercel.
- `backend/`: Express API; deploy to Render.
- Supabase Postgres: persistent storage. Render's free filesystem is ephemeral, so participant accounts and assignments are stored in Supabase.

The Supabase **service-role key belongs only on Render**, never in frontend code or Vercel variables.

## 1. Create or update the Supabase database

1. Create a free project at https://supabase.com/ (or use the existing project).
2. Open **SQL Editor** and run `backend/drop-table.sql` (or manually drop `public.participants`). This permanently deletes the old table and every saved assignment.
3. Immediately run `backend/schema.sql` to recreate the table, its unique constraints, and its no-self-assignment rule.

   **Do not run `npm run seed` between dropping the table and recreating it.** The seed script requires `public.participants` to exist and be empty.

   For a future reset where you want to keep the table structure, use `backend/reset.sql` instead; it truncates all participant rows without dropping the table.

## 2. Configure and seed the backend

1. Install Node.js 20+.
2. In a terminal:
   ```bash
   cd backend
   npm install
   ```
3. Copy `.env.example` to `.env` and fill:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `JWT_SECRET` (use a long random secret)
   - `CORS_ORIGIN` (your Vercel URL, e.g. `https://your-app.vercel.app`)
4. Verify the 19 entries in `participants.json`.
5. Run the automated draw tests:
   ```bash
   npm test
   ```
6. After confirming the table exists and is empty, run the seed command once:
   ```bash
   npm run seed
   ```
   The seed command refuses to run if the database is not empty. It creates and verifies one complete 19-person circle and writes `backend/credentials.csv`. If the table is missing, run `backend/schema.sql` first.

   The included private `credentials.csv` retains the original passcodes for the 18 continuing participants and contains a newly generated passcode for Sandeep Rawat. The seed script hashes and inserts these passcodes. If you intentionally remove `credentials.csv`, new passcodes will be generated for everyone.

7. Share each participant **only their own** passcode. Keep `credentials.csv` private; never upload it to GitHub, Vercel, or Render.

## 3. Deploy backend to Render (free)

1. Push the project to a private GitHub repository. `.env` files and `credentials.csv` are excluded by `.gitignore`.
2. Create a **Web Service** on https://render.com/ and connect the repo.
3. Set **Root Directory** to `backend`.
4. Build command: `npm install`.
5. Start command: `npm start`.
6. Add the backend environment variables in Render's Environment settings.
7. Deploy and copy the Render service URL, e.g. `https://secret-santa-api.onrender.com`.

Render free services may sleep when idle. Supabase is the persistent database.

## 4. Deploy frontend to Vercel

1. Import the same repo into https://vercel.com/.
2. Set **Root Directory** to `frontend`.
3. Add `VITE_API_BASE` = your Render URL (no trailing slash). For local development, copy `frontend/.env.example` to `frontend/.env`.
4. Deploy. If you change this variable, redeploy.
5. Add the final Vercel domain to Render's `CORS_ORIGIN` and redeploy the backend.

## 5. Test before sharing

- Confirm `/api/health` returns `ok: true` and `expectedParticipants: 19`.
- Log in using a participant account and confirm the wheel shows 19 names.
- Spin and verify the recipient shown matches the pointer.
- Log in as another participant and verify that their saved recipient is different.
- Confirm every recipient appears exactly once and nobody is assigned themselves (the seed script verifies the complete circle before reporting success).

## Security notes

- Passcodes are six-character hexadecimal values generated with a cryptographic random generator and stored as bcrypt hashes.
- Assignments are generated once and saved in Postgres; the wheel is shuffled for display only and does not change assignments.
- The API never returns the full assignment circle or another participant's credentials.
- The reveal endpoint always returns the same assigned recipient for the logged-in user.
- Do not commit `.env`, `credentials.csv`, or the Supabase service-role key.
- This is a lightweight private-party app. Anyone who gets a participant's email and passcode can sign in as them.

## Resetting the draw later

To intentionally replace the draw, first back up the private credentials file if you need it. Run `backend/reset.sql` in Supabase SQL Editor, then run `npm run seed` from `backend`. The seed script reuses passcodes for matching emails where possible and creates new codes for new participants.
