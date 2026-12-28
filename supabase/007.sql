-- Apply after 006. A manager no longer has to work every day, and staff can be added without a link.
begin;
-- Same rule as requestProgress() in src/domain.ts.
create or replace function haru_private.crowded_days(p jsonb) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(d order by d),'[]'::jsonb) from (
  select d,count(*) size,count(*) filter(where asked) total
  from generate_series(1,extract(day from ((p->>'month')||'-01')::date+interval '1 month - 1 day')::int) d
  cross join lateral (select coalesce(p->'requests'->(e->>'id')->'dates' @> jsonb_build_array(d),false) asked
   from jsonb_array_elements(p->'staff') e) s
  group by d) t
 where total>greatest(0,size-greatest(1,case when p->'mandatory' @> jsonb_build_array(d) then size else coalesce((p->'overrides'->>d::text)::int,(p->>'min')::int) end))
$$;
create or replace function haru_private.save_as(actor uuid,m text,expected integer,action text,payload jsonb) returns void language plpgsql security definer set search_path='' as $$
declare me public.team; p jsonb; rev int; stage text; firstday date; n int; e jsonb; r jsonb; i int; d int; oncount int; required int; q int; span int; h int; today date:=(now() at time zone 'Asia/Seoul')::date;
begin
 select * into strict me from public.team where id=actor;
 if m is null or m !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'invalid month'; end if;
 firstday:=(m||'-01')::date;
 n:=extract(day from firstday+interval '1 month - 1 day');
 perform pg_advisory_xact_lock(hashtext(m));
 select body,version into p,rev from public.plans where month=m for update;
 if action is distinct from 'request' and coalesce(rev,0) is distinct from expected then raise exception '다른 변경이 있습니다. 새로고침하세요.'; end if;
 stage:=coalesce(p->>'phase','setup');
 if stage='open' and today>(p->>'end')::date then
  stage:='closed'; p:=jsonb_set(p,'{phase}','"closed"');
 end if;
 if action='request' then
  if stage<>'open' or today not between (p->>'start')::date and (p->>'end')::date or not exists(select 1 from jsonb_array_elements(p->'staff') s where s->>'id'=me.id::text) then raise exception '신청할 수 없습니다.';end if;
  if jsonb_typeof(payload->'dates') is distinct from 'array' or jsonb_typeof(payload->'pref') is distinct from 'array' or jsonb_typeof(payload->'notes') is distinct from 'object'
   or exists(select 1 from jsonb_array_elements(payload->'dates') v where jsonb_typeof(v)<>'number' or v::text !~ '^[0-9]+$' or v::int not between 1 and n)
   or exists(select 1 from jsonb_array_elements(payload->'pref') v where jsonb_typeof(v)<>'number' or v::text !~ '^[1-7]$')
   or jsonb_array_length(payload->'dates')<>(select count(distinct v) from jsonb_array_elements(payload->'dates') v)
   or exists(select 1 from jsonb_each(payload->'notes') where jsonb_typeof(value)<>'string' or length(value::text)>502) then raise exception 'invalid request';end if;
  r:=p->'requests'->(me.id::text);
  -- Other people's saves are fine. Only a newer request by the same person conflicts; resending the same one does not.
  if (expected is null or coalesce((r->>'at')::int,0)>expected) and r-'at' is distinct from payload-'at'
   then raise exception '내 신청이 다른 화면에서 먼저 바뀌었습니다. 새로고침해 확인하세요.';end if;
  if exists(select from jsonb_array_elements(payload->'dates') v
    where p->'mandatory' @> jsonb_build_array(v) and not coalesce(r->'dates' @> jsonb_build_array(v),false))
    then raise exception '전원 출근일에는 신청할 수 없습니다.'; end if;
  -- Keep previously submitted dates and reasons when a date becomes mandatory.
  for d in select value::int from jsonb_array_elements(r->'dates')
    where p->'mandatory' @> jsonb_build_array(value) loop
   if not (payload->'dates' @> jsonb_build_array(d)) then
    payload:=jsonb_set(payload,'{dates}',(payload->'dates')||jsonb_build_array(d));
   end if;
   payload:=payload #- array['notes',d::text];
   if r->'notes' ? d::text then payload:=jsonb_set(payload,array['notes',d::text],r->'notes'->(d::text));end if;
  end loop;
  select value into e from jsonb_array_elements(p->'staff') where value->>'id'=me.id::text;
  if e->>'role'<>'part' and jsonb_array_length(payload->'dates')>(e->>'quota')::int
   then raise exception '월 휴무 횟수를 초과했습니다.';end if;
  p:=jsonb_set(p,array['requests',me.id::text],payload||jsonb_build_object('at',rev+1));
 elsif not me.admin then raise exception '관리자 전용';
 elsif action='conditions' and stage in ('open','closed') then
  if jsonb_typeof(payload->'mandatory') is distinct from 'array'
    or jsonb_typeof(payload->'overrides') is distinct from 'object'
    or coalesce((payload->>'min')::int,0)<1
    or (payload->>'start')::date is null or (payload->>'end')::date is null
    or (payload->>'start')::date>(payload->>'end')::date
    or exists(select from jsonb_array_elements(payload->'mandatory') v where jsonb_typeof(v)<>'number' or v::int not between 1 and n)
    or exists(select from jsonb_each(payload->'overrides') where key::int not between 1 and n or jsonb_typeof(value)<>'number' or value::int<1)
   then raise exception '근무 조건을 확인하세요.';end if;
  select p||jsonb_object_agg(key,value) into p from jsonb_each(payload)
    where key in ('start','end','min','overrides','mandatory','season','seasonMin');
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
   select count(*) into oncount from jsonb_array_elements(p->'staff') s where not ((p->'off'->(s->>'id')) @> jsonb_build_array(d));
   required:=case when p->'mandatory' @> jsonb_build_array(d) then jsonb_array_length(p->'staff') else coalesce((p->'overrides'->>d::text)::int,(p->>'min')::int) end;
   if oncount<required then raise exception '%일 인원 부족',d;end if;
  end loop;
  p:=jsonb_set(p,'{phase}','"published"');
 else raise exception '상태를 다시 확인하세요.';end if;
 insert into public.plans values(m,coalesce(rev,0)+1,p) on conflict(month) do update set body=excluded.body,version=excluded.version;
end $$;
create function public.add_staff(employee_name text,job text,target int) returns uuid language plpgsql security definer set search_path='' as $$
declare employee uuid:=gen_random_uuid();
begin
 perform haru_private.boss();
 if employee_name is null or length(btrim(employee_name)) not between 1 and 50 or (job='part' and target>7) then raise exception '직원 정보를 확인하세요.';end if;
 insert into public.team(id,name,role,quota) values(employee,btrim(employee_name),job,target);
 return employee;
end $$;
revoke all on function haru_private.crowded_days(jsonb),haru_private.save_as(uuid,text,int,text,jsonb) from public,anon,authenticated;
revoke all on function public.add_staff(text,text,int) from public,anon;
grant execute on function public.add_staff(text,text,int) to authenticated;
notify pgrst,'reload schema';
commit;
select 'HARU_STAFF_READY' as result;
