create table if not exists public.participants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null unique,
  passcode_hash text not null,
  assigned_to uuid unique references public.participants(id) deferrable initially deferred,
  created_at timestamptz not null default now()
);

alter table public.participants enable row level security;
-- No anon/authenticated policies are intentionally created.
-- The backend accesses this table using the service-role key only.


-- Keep self-assignments impossible even if rows are edited outside the seed script.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'participants_no_self_assignment'
      and conrelid = 'public.participants'::regclass
  ) then
    alter table public.participants
      add constraint participants_no_self_assignment
      check (assigned_to is null or assigned_to <> id);
  end if;
end
$$;
