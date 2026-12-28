-- Apply after 008. Fixed days off, day-off swaps and urgent changes after publishing.
-- requests[id].must: days the employee marked. fixed[id]: days an admin accepted.
-- absent[id]: absences not taken from the monthly days off. swaps, changes: history.
begin;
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
  if payload ? 'must' and (jsonb_typeof(payload->'must')<>'array' or not (payload->'dates' @> (payload->'must'))) then raise exception 'invalid request';end if;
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
    or coalesce((payload->>'swapDays')::int,3) not between 1 and 28
    or exists(select from jsonb_array_elements(payload->'mandatory') v where jsonb_typeof(v)<>'number' or v::int not between 1 and n)
    or exists(select from jsonb_each(payload->'overrides') where key::int not between 1 and n or jsonb_typeof(value)<>'number' or value::int<1)
   then raise exception '근무 조건을 확인하세요.';end if;
  select p||jsonb_object_agg(key,value) into p from jsonb_each(payload)
    where key in ('start','end','min','overrides','mandatory','season','seasonMin','swapDays');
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
   if oncount<required and coalesce(btrim(payload->>'reason'),'')='' then raise exception '%일 인원이 부족합니다. 사유를 입력하세요.',d;end if;
  end loop;
  p:=jsonb_set(p-'exception','{phase}','"published"');
  if coalesce(btrim(payload->>'reason'),'')<>'' then p:=p||jsonb_build_object('exception',left(btrim(payload->>'reason'),240));end if;
 else raise exception '상태를 다시 확인하세요.';end if;
 insert into public.plans values(m,coalesce(rev,0)+1,p) on conflict(month) do update set body=excluded.body,version=excluded.version;
end $$;
create or replace function haru_private.read_as(actor uuid,m text) returns jsonb language plpgsql security definer set search_path='' as $$
declare me public.team; p jsonb; rev integer; req jsonb; person text; gone jsonb;
begin
 select * into strict me from public.team where id=actor;
 select body,version into p,rev from public.plans where month=m;
 if p->>'phase'='open' and (p->>'end')::date < (now() at time zone 'Asia/Seoul')::date then
  p:=jsonb_set(p,'{phase}','"closed"');
 end if;
 if p is not null and me.operator then
  select coalesce(jsonb_object_agg(key,value||jsonb_build_object('notes','{}'::jsonb)),'{}') into req from jsonb_each(p->'requests');
  p:=jsonb_set(p,'{requests}',req)||jsonb_build_object(
   'swaps',(select coalesce(jsonb_agg(v-'memo' order by ord),'[]') from jsonb_array_elements(p->'swaps') with ordinality s(v,ord)),
   'changes',(select coalesce(jsonb_agg(v-'reason' order by ord),'[]') from jsonb_array_elements(p->'changes') with ordinality c(v,ord)));
 elsif p is not null and not me.admin then
  if not exists(select 1 from jsonb_array_elements(p->'staff') e where e->>'id'=me.id::text) then p:=null;
  else
   select coalesce(jsonb_object_agg(key,case when key=me.id::text then value else jsonb_build_object('dates',value->'dates','notes','{}'::jsonb,'pref','[]'::jsonb) end),'{}') into req from jsonb_each(p->'requests');
   if p->>'phase'<>'published' then p:=p||jsonb_build_object('crowded',haru_private.crowded_days(p)); end if;
   p:=jsonb_set(p,'{requests}',req);
   p:=jsonb_set(p - 'min' - 'overrides' - 'season' - 'seasonMin' - 'exception','{staff}',
    (select jsonb_agg(case when e->>'id'=me.id::text then e else jsonb_build_object('id',e->'id','name',e->'name') end order by ord)
     from jsonb_array_elements(p->'staff') with ordinality as people(e,ord)));
   if p->>'phase'<>'published' then p:=jsonb_set(p,'{off}','{}'); end if;
   -- Someone else's absence looks like a day off. Its reason and whether it was charged stay with admins.
   for person,gone in select key,value from jsonb_each(p->'absent') where key<>me.id::text loop
    p:=jsonb_set(p,array['off',person],coalesce(p->'off'->person,'[]')||gone);
   end loop;
   p:=p||jsonb_build_object(
    'absent',jsonb_build_object(me.id,coalesce(p->'absent'->(me.id::text),'[]')),
    'fixed',jsonb_build_object(me.id,coalesce(p->'fixed'->(me.id::text),'[]')),
    'swaps',(select coalesce(jsonb_agg(v order by ord),'[]') from jsonb_array_elements(p->'swaps') with ordinality s(v,ord) where me.id::text in (v->>'from',v->>'to')),
    'changes',(select coalesce(jsonb_agg(case when v->>'absent'=me.id::text then v-'reason' else v-'reason'-'charged' end order by ord),'[]')
     from jsonb_array_elements(p->'changes') with ordinality c(v,ord) where me.id::text in (v->>'absent',v->>'cover')));
  end if;
 end if;
 return jsonb_build_object('me',me.id,'admin',me.admin,'operator',me.operator,'plan',p||jsonb_build_object('version',rev),
 'waiting',case when me.admin then (select coalesce(jsonb_object_agg(month,n),'{}') from (select month,(select count(*) from jsonb_array_elements(body->'swaps') s where s->>'status'='wait') n from public.plans) w where n>0) else '{}'::jsonb end,
 'team',case when me.admin then (select coalesce(jsonb_agg(to_jsonb(t)-'admin'-'admin_account'-'operator' order by name),'[]') from public.team t where not t.operator and not exists(select from public.staff_access a where a.staff_id=t.id and a.disabled)) else '[]'::jsonb end);
end $$;


create function haru_private.with_day(a jsonb,d int,included boolean) returns jsonb language sql immutable set search_path='' as $$
 select coalesce(jsonb_agg(v order by v),'[]') from (
  select v::int v from jsonb_array_elements_text(coalesce(a,'[]')) v where v::int<>d union select d where included) t
$$;
create function haru_private.away(p jsonb,who text,d int) returns boolean language sql immutable set search_path='' as $$
 select coalesce(p->'off'->who @> jsonb_build_array(d),false) or coalesce(p->'absent'->who @> jsonb_build_array(d),false)
$$;
create function haru_private.swap_fits(p jsonb,s jsonb) returns boolean language sql immutable set search_path='' as $$
 select coalesce(s->>'from'<>s->>'to' and (s->>'give')::int<>(s->>'take')::int
  and p->'off'->(s->>'from') @> jsonb_build_array((s->>'give')::int)
  and p->'off'->(s->>'to') @> jsonb_build_array((s->>'take')::int)
  and not haru_private.away(p,s->>'to',(s->>'give')::int)
  and not haru_private.away(p,s->>'from',(s->>'take')::int),false)
$$;
-- Same rules as change() in src/domain.ts.
create function haru_private.change_as(actor uuid,m text,expected integer,action text,payload jsonb) returns void language plpgsql security definer set search_path='' as $$
declare me public.team; p jsonb; rev int; s jsonb; i int; d int; who text; cover text; note text:=left(btrim(coalesce(payload->>'reason','')),240);
 today date:=(now() at time zone 'Asia/Seoul')::date;
begin
 select * into strict me from public.team where id=actor;
 perform pg_advisory_xact_lock(hashtext(m));
 select body,version into p,rev from public.plans where month=m for update;
 if p is null then raise exception '이 달의 근무표가 없습니다.'; end if;
 if action<>'swap' then
  if not me.admin then raise exception '관리자 전용'; end if;
  if rev is distinct from expected then raise exception '다른 변경이 있습니다. 새로고침하세요.'; end if;
 end if;
 if action='fix' then
  who:=payload->>'employee'; d:=(payload->>'day')::int;
  if p->>'phase' not in ('open','closed','draft') then raise exception '공개한 근무표에는 휴무를 고정할 수 없습니다.'; end if;
  if who is null or d is null or ((payload->>'on')::boolean is not false and
   (not coalesce(p->'requests'->who->'must' @> jsonb_build_array(d),false) or p->'mandatory' @> jsonb_build_array(d)))
   then raise exception '직원이 꼭 쉬어야 한다고 표시한 날만 고정할 수 있습니다.'; end if;
  p:=p||jsonb_build_object('fixed',coalesce(p->'fixed','{}')||jsonb_build_object(who,haru_private.with_day(p->'fixed'->who,d,(payload->>'on')::boolean is not false)));
 elsif p->>'phase'<>'published' then raise exception '근무표를 확정한 뒤에 바꿀 수 있습니다.';
 elsif action='swap' then
  s:=jsonb_build_object('id',gen_random_uuid(),'from',me.id,'to',payload->>'to','give',(payload->>'give')::int,'take',(payload->>'take')::int,
   'memo',left(btrim(coalesce(payload->>'memo','')),240),'status','wait','at',today);
  if not haru_private.swap_fits(p,s) then raise exception '근무표가 바뀌었습니다. 교환할 날짜를 다시 확인하세요.'; end if;
  if today>(m||'-01')::date+least((s->>'give')::int,(s->>'take')::int)-1-coalesce((p->>'swapDays')::int,3)
   then raise exception '교환 요청 마감이 지났습니다. 관리자에게 문의하세요.'; end if;
  if exists(select from jsonb_array_elements(p->'swaps') o where o->>'status'='wait' and o->>'from'=s->>'from' and o->>'give'=s->>'give')
   then raise exception '이 휴무일은 이미 교환을 요청했습니다.'; end if;
  p:=p||jsonb_build_object('swaps',coalesce(p->'swaps','[]')||jsonb_build_array(s));
 elsif action='decide' then
  select ord::int-1,v into i,s from jsonb_array_elements(p->'swaps') with ordinality o(v,ord) where v->>'id'=payload->>'id' and v->>'status'='wait';
  if not found then raise exception '이미 처리한 요청입니다.'; end if;
  if (payload->>'ok')::boolean is true then
   if not haru_private.swap_fits(p,s) then raise exception '근무표가 바뀌어 승인할 수 없습니다. 사유를 적어 반려하세요.'; end if;
   if (m||'-01')::date+least((s->>'give')::int,(s->>'take')::int)-1<today then raise exception '이미 지난 날짜는 교환할 수 없습니다.'; end if;
   p:=jsonb_set(p,array['off',s->>'from'],haru_private.with_day(haru_private.with_day(p->'off'->(s->>'from'),(s->>'give')::int,false),(s->>'take')::int,true));
   p:=jsonb_set(p,array['off',s->>'to'],haru_private.with_day(haru_private.with_day(p->'off'->(s->>'to'),(s->>'take')::int,false),(s->>'give')::int,true));
   s:=s||jsonb_build_object('status','ok','done',today);
  else
   if note='' then raise exception '반려 사유를 입력하세요.'; end if;
   s:=s||jsonb_build_object('status','no','done',today,'reason',note);
  end if;
  p:=jsonb_set(p,array['swaps',i::text],s);
 elsif action='urgent' then
  d:=(payload->>'day')::int; who:=payload->>'absent'; cover:=payload->>'cover';
  if note='' then raise exception '변경 사유를 입력하세요.'; end if;
  if d is null or d not between 1 and extract(day from (m||'-01')::date+interval '1 month - 1 day') or (who is null and cover is null)
   or (who is not null and (not p->'off' ? who or haru_private.away(p,who,d)))
   or (cover is not null and not haru_private.away(p,cover,d))
   then raise exception '근무표가 바뀌었습니다. 날짜와 직원을 다시 확인하세요.'; end if;
  p:=p||jsonb_build_object('absent',coalesce(p->'absent','{}'));
  if who is not null then
   p:=jsonb_set(p,array[case when (payload->>'charged')::boolean is true then 'off' else 'absent' end,who],
    haru_private.with_day(p->(case when (payload->>'charged')::boolean is true then 'off' else 'absent' end)->who,d,true));
  end if;
  if cover is not null then
   p:=jsonb_set(p,array['off',cover],haru_private.with_day(p->'off'->cover,d,false));
   p:=jsonb_set(p,array['absent',cover],haru_private.with_day(p->'absent'->cover,d,false));
  end if;
  p:=p||jsonb_build_object('changes',coalesce(p->'changes','[]')||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
   'at',today,'day',d,'absent',who,'charged',case when who is not null then (payload->>'charged')::boolean is true end,'cover',cover,'reason',note))));
 else raise exception '상태를 다시 확인하세요.'; end if;
 update public.plans set body=p,version=rev+1 where month=m;
end $$;
create or replace function public.calendar_save(m text,expected integer,action text,payload jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 if action in ('fix','swap','decide','urgent') then perform haru_private.change_as(haru_private.boss(),m,expected,action,payload);
 else perform haru_private.save_as(haru_private.boss(),m,expected,action,payload); end if;
end $$;
create function public.staff_swap(m text,payload jsonb,session_token text) returns void language sql security definer set search_path='' as $$
 select haru_private.change_as(haru_private.staff(session_token),m,null,'swap',payload)
$$;
revoke all on all functions in schema haru_private from public,anon,authenticated;
revoke all on function public.calendar_save(text,int,text,jsonb),public.staff_swap(text,jsonb,text) from public,anon;
grant execute on function public.calendar_save(text,int,text,jsonb) to authenticated;
grant execute on function public.staff_swap(text,jsonb,text) to anon,authenticated;
notify pgrst,'reload schema';
commit;
select 'HARU_CHANGES_READY' as result;
