create table public.billing_links (
  subscription_id text primary key check (subscription_id ~ '^sub_[A-Za-z0-9]+$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index billing_links_user_created_idx on public.billing_links(user_id, created_at desc);
alter table public.billing_links enable row level security;
revoke all on public.billing_links from anon, authenticated;
grant select, insert on public.billing_links to service_role;
