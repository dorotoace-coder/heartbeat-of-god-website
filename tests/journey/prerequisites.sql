reset role;
create table public.member_profile_intake(user_id uuid primary key,member_type text,reviewed_at timestamptz);
create table public.email_suppressions(email text primary key);
