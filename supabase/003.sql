-- Apply once after 001 and 002.
begin;
create schema haru_private;
revoke all on schema haru_private from public,anon,authenticated;
alter table public.team drop constraint team_id_fkey;
alter table public.team add column admin_account uuid generated always as (case when admin then id end) stored references auth.users(id);
create table public.staff_access(
 staff_id uuid primary key references public.team(id), disabled boolean not null default false,
 link_hash bytea unique,link_until timestamptz, session_hash bytea unique,session_until timestamptz
);
alter table public.staff_access enable row level security;
revoke all on public.staff_access from public,anon,authenticated;
revoke all on function public.register_employee(text,text,text,int),public.list_enrollments(),public.revoke_enrollment(text) from authenticated;
create or replace function public.claim_membership() returns boolean
language plpgsql security definer set search_path='' as $$
declare account uuid:=auth.uid(); addr text; entry public.enrollments;
begin
 if account is null then return false; end if;
 if exists(select 1 from public.team where id=account and admin) then return true; end if;
 select lower(btrim(email)) into addr from auth.users where id=account and email_confirmed_at is not null;
 if addr is null then return false; end if;
 delete from public.enrollments where email=addr and admin returning * into entry;
 if found then
  insert into public.team(id,name,role,quota,admin) values(account,entry.name,entry.role,entry.quota,entry.admin);
 end if;
 return exists(select 1 from public.team where id=account and admin);
end $$;

create function haru_private.read_as(actor uuid,m text) returns jsonb language plpgsql security definer set search_path='' as $$
declare me public.team; p jsonb; rev integer; req jsonb;
begin
 select * into strict me from public.team where id=actor;
 select body,version into p,rev from public.plans where month=m;
 if p is not null and not me.admin then
  if not exists(select 1 from jsonb_array_elements(p->'staff') e where e->>'id'=me.id::text) then p:=null;
  else
   select coalesce(jsonb_object_agg(key,case when key=me.id::text then value else jsonb_build_object('dates',value->'dates','notes','{}'::jsonb,'pref','[]'::jsonb) end),'{}') into req from jsonb_each(p->'requests');
   p:=jsonb_set(p,'{requests}',req);
   if p->>'phase'<>'published' then p:=jsonb_set(p,'{off}','{}'); end if;
  end if;
 end if;
 return jsonb_build_object('me',me.id,'admin',me.admin,'plan',p||jsonb_build_object('version',rev),
 'team',case when me.admin then (select jsonb_agg(to_jsonb(t)-'admin'-'admin_account' order by name) from public.team t where not exists(select from public.staff_access a where a.staff_id=t.id and a.disabled)) else '[]'::jsonb end);
end $$;

create function haru_private.save_as(actor uuid,m text,expected integer,action text,payload jsonb) returns void language plpgsql security definer set search_path='' as $$
declare me public.team; p jsonb; rev int; stage text; firstday date; n int; e jsonb; r jsonb; i int; d int; oncount int; managers int; required int; q int; span int; h int; today date:=(now() at time zone 'Asia/Seoul')::date;
begin
 select * into strict me from public.team where id=actor;
 if m is null or m !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'invalid month'; end if;
 firstday:=(m||'-01')::date;
 n:=extract(day from firstday+interval '1 month - 1 day');
 perform pg_advisory_xact_lock(hashtext(m));
 select body,version into p,rev from public.plans where month=m for update;
 if coalesce(rev,0) is distinct from expected then raise exception '다른 변경이 있습니다. 새로고침하세요.'; end if;
 stage:=coalesce(p->>'phase','setup');
 if action='request' then
  if stage<>'open' or today not between (p->>'start')::date and (p->>'end')::date or not exists(select 1 from jsonb_array_elements(p->'staff') s where s->>'id'=me.id::text) then raise exception '신청할 수 없습니다.';end if;
  if jsonb_typeof(payload->'dates') is distinct from 'array' or jsonb_typeof(payload->'pref') is distinct from 'array' or jsonb_typeof(payload->'notes') is distinct from 'object'
   or exists(select 1 from jsonb_array_elements(payload->'dates') v where jsonb_typeof(v)<>'number' or v::text !~ '^[0-9]+$' or v::int not between 1 and n)
   or exists(select 1 from jsonb_array_elements(payload->'pref') v where jsonb_typeof(v)<>'number' or v::text !~ '^[1-7]$')
   or jsonb_array_length(payload->'dates')<>(select count(distinct v) from jsonb_array_elements(payload->'dates') v)
   or exists(select 1 from jsonb_each(payload->'notes') where jsonb_typeof(value)<>'string' or length(value::text)>502) then raise exception 'invalid request';end if;
  p:=jsonb_set(p,array['requests',me.id::text],payload);
 elsif not me.admin then raise exception '관리자 전용';
 elsif action='open' and stage='setup' then
  p:=payload||jsonb_build_object('month',m,'phase','open','off','{}'::jsonb,'requests','{}'::jsonb);
  if (p->>'start')::date is null or (p->>'end')::date is null or (p->>'start')::date>(p->>'end')::date or coalesce((p->>'min')::int,0)<1 or coalesce(jsonb_array_length(p->'staff'),0)=0 or jsonb_array_length(p->'staff')<>(select count(distinct v->>'id') from jsonb_array_elements(p->'staff') v)
   or exists(select 1 from jsonb_array_elements(p->'staff') v where not exists(select 1 from public.team t where t.id::text=v->>'id' and not exists(select from public.staff_access a where a.staff_id=t.id and a.disabled)) or coalesce(v->>'role','') not in ('manager','staff','part') or coalesce((v->>'quota')::int,-1) not between 0 and (case when v->>'role'='part' then 7 else n end))
   then raise exception '운영 조건을 확인하세요.'; end if;
 elsif action='close' and stage='open' then p:=jsonb_set(p,'{phase}','"closed"');
 elsif action='draft' and stage in ('draft','closed') then
  if jsonb_typeof(payload) is distinct from 'object' then raise exception 'invalid draft';end if;
  p:=jsonb_set(jsonb_set(p,'{off}',payload),'{phase}','"draft"');
 elsif action='publish' and stage='draft' then
  if (select count(*) from jsonb_object_keys(p->'off'))<>jsonb_array_length(p->'staff') then raise exception '직원 수 오류'; end if;
  for e in select value from jsonb_array_elements(p->'staff') loop
   r:=p->'off'->(e->>'id');q:=(e->>'quota')::int;
   if jsonb_typeof(r) is distinct from 'array' or jsonb_array_length(r)<>(select count(distinct v) from jsonb_array_elements(r) v) or exists(select 1 from jsonb_array_elements(r) v where jsonb_typeof(v)<>'number' or v::text !~ '^[0-9]+$' or v::int not between 1 and n) then raise exception '배정 오류';end if;
   if e->>'role'='part' then
    i:=1;
    while i<=n loop
     span:=least(n-i+1,8-extract(isodow from firstday+(i-1))::int);
     select count(*) into h from jsonb_array_elements_text(r) v where v::int between i and i+span-1;
     if span-h<>round(q*span/7.0) then raise exception '주별 목표 불일치';end if;
     i:=i+span;
    end loop;
   elsif jsonb_array_length(r)<>q then raise exception '월 휴무 불일치';end if;
  end loop;
  for d in 1..n loop
   select count(*),count(*) filter(where s->>'role'='manager') into oncount,managers from jsonb_array_elements(p->'staff') s where not ((p->'off'->(s->>'id')) @> jsonb_build_array(d));
   required:=case when p->'mandatory' @> jsonb_build_array(d) then jsonb_array_length(p->'staff') else coalesce((p->'overrides'->>d::text)::int,(p->>'min')::int) end;
   if managers<1 or oncount<required then raise exception '%일 인원 부족',d;end if;
  end loop;
  p:=jsonb_set(p,'{phase}','"published"');
 else raise exception '상태를 다시 확인하세요.';end if;
 insert into public.plans values(m,expected+1,p) on conflict(month) do update set body=excluded.body,version=excluded.version;
end $$;
create function haru_private.boss() returns uuid language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from public.team where admin and id=auth.uid()) then raise exception '관리자 전용'; end if;
 return auth.uid();
end $$;
create or replace function public.calendar_read(m text) returns jsonb language sql security definer set search_path='' as $$
 select haru_private.read_as(haru_private.boss(),m)
$$;
create or replace function public.calendar_save(m text,expected integer,action text,payload jsonb) returns void language sql security definer set search_path='' as $$
 select haru_private.save_as(haru_private.boss(),m,expected,action,payload)
$$;
create function haru_private.secret() returns text language sql volatile set search_path='' as $$
 select replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','')
$$;
create function public.issue_staff_link(employee uuid,employee_name text,job text,target int) returns jsonb language plpgsql security definer set search_path='' as $$
declare k text:=haru_private.secret();
begin
 perform haru_private.boss();
 if employee is null then
  if length(btrim(employee_name)) not between 1 and 50 or (job='part' and target>7) then raise exception '직원 정보를 확인하세요.';end if;
  employee:=gen_random_uuid();
  insert into public.team(id,name,role,quota) values(employee,btrim(employee_name),job,target);
 elsif not exists(select from public.team where id=employee and not admin) then raise exception '직원 정보를 확인하세요.'; end if;
 insert into public.staff_access(staff_id,link_hash,link_until) values(employee,sha256(convert_to(k,'UTF8')),now()+interval '24 hours')
 on conflict(staff_id) do update set disabled=false,link_hash=excluded.link_hash,link_until=excluded.link_until,session_hash=null,session_until=null;
 return jsonb_build_object('id',employee,'token',k);
end $$;
create function public.disable_staff(employee uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 perform haru_private.boss();
 insert into public.staff_access(staff_id,disabled) select id,true from public.team where id=employee and not admin
 on conflict(staff_id) do update set disabled=true,session_hash=null,link_hash=null,session_until=null,link_until=null;
 if not found then raise exception '직원을 찾을 수 없습니다.'; end if;
end $$;
create function public.staff_status() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform haru_private.boss();
 return (select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'role',t.role,'quota',t.quota,'status',
 case when a.disabled then '차단' when a.session_until>now() then '연결됨' when a.link_until>now() then '접속 대기' else '미연결' end) order by t.name,t.id),'[]')
 from public.team t left join public.staff_access a on a.staff_id=t.id where not t.admin);
end $$;
create function public.redeem_staff_link(token text) returns text language plpgsql security definer set search_path='' as $$
declare k text:=haru_private.secret();
begin
 update public.staff_access set link_hash=null,link_until=null,session_hash=sha256(convert_to(k,'UTF8')),session_until=now()+interval '90 days'
 where link_hash=sha256(convert_to(token,'UTF8')) and link_until>now() and not disabled;
 if not found then raise exception '이미 사용했거나 만료된 링크입니다.'; end if;
 return k;
end $$;
create function haru_private.staff(session_token text) returns uuid language plpgsql security definer set search_path='' as $$
declare employee uuid;
begin
 select a.staff_id into employee from public.staff_access a join public.team t on t.id=a.staff_id
 where not t.admin and not a.disabled and a.session_hash=sha256(convert_to(session_token,'UTF8')) and a.session_until>now() for share of a,t;
 if not found then raise exception '직원 연결이 종료되었습니다. 관리자에게 새 링크를 요청하세요.';end if;
 return employee;
end $$;
create function public.staff_calendar_read(m text,session_token text) returns jsonb language sql security definer set search_path='' as $$
 select haru_private.read_as(haru_private.staff(session_token),m)
$$;
create function public.staff_request(m text,expected integer,payload jsonb,session_token text) returns void language sql security definer set search_path='' as $$
 select haru_private.save_as(haru_private.staff(session_token),m,expected,'request',payload)
$$;
create function public.staff_logout(session_token text) returns void language sql security definer set search_path='' as $$
 update public.staff_access set session_hash=null,session_until=null where session_hash=sha256(convert_to(session_token,'UTF8'))
$$;
revoke all on all functions in schema haru_private from public,anon,authenticated;
revoke all on function public.issue_staff_link(uuid,text,text,int),public.disable_staff(uuid),public.staff_status() from public,anon;
grant execute on function public.issue_staff_link(uuid,text,text,int),public.disable_staff(uuid),public.staff_status() to authenticated;
revoke all on function public.staff_calendar_read(text,text),public.staff_request(text,int,jsonb,text),public.staff_logout(text),public.redeem_staff_link(text) from public;
grant execute on function public.staff_calendar_read(text,text),public.staff_request(text,int,jsonb,text),public.staff_logout(text),public.redeem_staff_link(text) to anon,authenticated;
notify pgrst,'reload schema';
commit;
select 'HARU_LINKS_READY' as result;
