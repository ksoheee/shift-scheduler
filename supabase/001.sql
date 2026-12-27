-- Single workplace. Provision accounts via Supabase Auth, then insert membership in the SQL editor.
create table public.team (
 id uuid primary key references auth.users(id), name text not null, admin boolean not null default false,
 role text not null check(role in ('manager','staff','part')), quota int not null check(quota between 0 and 31)
);
create table public.plans(month text primary key, version integer not null, body jsonb not null);
alter table public.team enable row level security;
alter table public.plans enable row level security;
revoke all on public.team,public.plans from public,anon,authenticated;

create function public.calendar_read(m text) returns jsonb language plpgsql security definer set search_path='' as $$
declare me public.team; p jsonb; rev integer; req jsonb;
begin
 select * into strict me from public.team where id=auth.uid();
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
 'team',case when me.admin then (select jsonb_agg(to_jsonb(t)-'admin' order by name) from public.team t) else '[]'::jsonb end);
end $$;

create function public.calendar_save(m text,expected integer,action text,payload jsonb) returns void language plpgsql security definer set search_path='' as $$
declare me public.team; p jsonb; rev int; stage text; firstday date; n int; e jsonb; r jsonb; i int; d int; oncount int; managers int; required int; q int; span int; h int; today date:=(now() at time zone 'Asia/Seoul')::date;
begin
 select * into strict me from public.team where id=auth.uid();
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
   or exists(select 1 from jsonb_array_elements(p->'staff') v where not exists(select 1 from public.team t where t.id::text=v->>'id') or coalesce(v->>'role','') not in ('manager','staff','part') or coalesce((v->>'quota')::int,-1) not between 0 and (case when v->>'role'='part' then 7 else n end))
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
revoke all on function public.calendar_read(text),public.calendar_save(text,int,text,jsonb) from public,anon;
grant execute on function public.calendar_read(text),public.calendar_save(text,int,text,jsonb) to authenticated;
