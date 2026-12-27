-- Requires Confirm email in Supabase Auth. Only the database operator can grant admin.
create table public.enrollments (
 email text primary key check (email = lower(btrim(email)) and length(email)<=254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
 name text not null check(length(btrim(name)) between 1 and 50),
 role text not null check(role in ('manager','staff','part')),
 quota int not null check(quota between 0 and case when role='part' then 7 else 31 end),
 admin boolean not null default false,
 created_at timestamptz not null default now()
);
alter table public.enrollments enable row level security;
revoke all on public.enrollments from public,anon,authenticated;

create function public.claim_membership() returns boolean
language plpgsql security definer set search_path='' as $$
declare account uuid:=auth.uid(); addr text; entry public.enrollments;
begin
 if account is null then return false; end if;
 if exists(select 1 from public.team where id=account) then return true; end if;
 select lower(btrim(email)) into addr from auth.users where id=account and email_confirmed_at is not null;
 if addr is null then return false; end if;
 delete from public.enrollments where email=addr returning * into entry;
 if found then
  insert into public.team(id,name,role,quota,admin) values(account,entry.name,entry.role,entry.quota,entry.admin);
 end if;
 return exists(select 1 from public.team where id=account);
end $$;

create function public.register_employee(address text, employee_name text, job text, target int)
returns void language plpgsql security definer set search_path='' as $$
declare addr text:=lower(btrim(address));
begin
 if not exists(select 1 from public.team where admin and id=auth.uid()) then raise exception '관리자 전용'; end if;
 if exists(select 1 from public.team t join auth.users u on u.id=t.id where lower(u.email)=addr)
 then raise exception '이미 등록된 직원입니다.'; end if;
 insert into public.enrollments(email,name,role,quota) values(addr,btrim(employee_name),job,target);
exception when unique_violation then raise exception '이미 등록 대기 중인 이메일입니다.';
end $$;

create function public.list_enrollments() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.team where admin and id=auth.uid()) then raise exception '관리자 전용'; end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('email',email,'name',name,'role',role,'quota',quota) order by created_at desc),'[]') from public.enrollments where not admin);
end $$;

create function public.revoke_enrollment(address text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.team where admin and id=auth.uid()) then raise exception '관리자 전용'; end if;
 delete from public.enrollments where email=lower(btrim(address)) and not admin;
 if not found then raise exception '대기 목록을 다시 확인하세요.'; end if;
end $$;

revoke all on function public.claim_membership(), public.register_employee(text,text,text,int), public.list_enrollments(), public.revoke_enrollment(text) from public,anon;
grant execute on function public.claim_membership(), public.register_employee(text,text,text,int), public.list_enrollments(), public.revoke_enrollment(text) to authenticated;
