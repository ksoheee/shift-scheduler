-- Apply after 007. The first admin becomes the operator: not on the roster, invites admins, never sees request reasons.
begin;
alter table public.team add column operator boolean not null default false check(admin or not operator);
update public.team set operator=true where id=(
 select t.id from public.team t join auth.users u on u.id=t.id where t.admin order by u.created_at,u.id limit 1);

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
  insert into public.team(id,name,role,quota,admin,operator)
  values(account,entry.name,entry.role,entry.quota,true,not exists(select from public.team where operator));
 end if;
 return exists(select 1 from public.team where id=account and admin);
end $$;

create or replace function haru_private.read_as(actor uuid,m text) returns jsonb language plpgsql security definer set search_path='' as $$
declare me public.team; p jsonb; rev integer; req jsonb;
begin
 select * into strict me from public.team where id=actor;
 select body,version into p,rev from public.plans where month=m;
 if p->>'phase'='open' and (p->>'end')::date < (now() at time zone 'Asia/Seoul')::date then
  p:=jsonb_set(p,'{phase}','"closed"');
 end if;
 if p is not null and me.operator then
  select coalesce(jsonb_object_agg(key,value||jsonb_build_object('notes','{}'::jsonb)),'{}') into req from jsonb_each(p->'requests');
  p:=jsonb_set(p,'{requests}',req);
 elsif p is not null and not me.admin then
  if not exists(select 1 from jsonb_array_elements(p->'staff') e where e->>'id'=me.id::text) then p:=null;
  else
   select coalesce(jsonb_object_agg(key,case when key=me.id::text then value else jsonb_build_object('dates',value->'dates','notes','{}'::jsonb,'pref','[]'::jsonb) end),'{}') into req from jsonb_each(p->'requests');
   if p->>'phase'<>'published' then p:=p||jsonb_build_object('crowded',haru_private.crowded_days(p)); end if;
   p:=jsonb_set(p,'{requests}',req);
   p:=jsonb_set(p - 'min' - 'overrides' - 'season' - 'seasonMin','{staff}',
    (select jsonb_agg(case when e->>'id'=me.id::text then e else jsonb_build_object('id',e->'id','name',e->'name') end order by ord)
     from jsonb_array_elements(p->'staff') with ordinality as people(e,ord)));
   if p->>'phase'<>'published' then p:=jsonb_set(p,'{off}','{}'); end if;
  end if;
 end if;
 return jsonb_build_object('me',me.id,'admin',me.admin,'operator',me.operator,'plan',p||jsonb_build_object('version',rev),
 'team',case when me.admin then (select coalesce(jsonb_agg(to_jsonb(t)-'admin'-'admin_account'-'operator' order by name),'[]') from public.team t where not t.operator and not exists(select from public.staff_access a where a.staff_id=t.id and a.disabled)) else '[]'::jsonb end);
end $$;

create function haru_private.operator() returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from public.team where operator and id=auth.uid()) then raise exception '운영자 전용'; end if;
end $$;
create function public.invite_admin(address text,employee_name text,job text,target int) returns void language plpgsql security definer set search_path='' as $$
declare addr text:=lower(btrim(address));
begin
 perform haru_private.operator();
 if exists(select from public.team t join auth.users u on u.id=t.id where t.admin and lower(u.email)=addr) then raise exception '이미 관리자인 이메일입니다.'; end if;
 insert into public.enrollments(email,name,role,quota,admin) values(addr,btrim(employee_name),job,target,true);
exception
 when unique_violation then raise exception '이미 초대한 이메일입니다.';
 when check_violation or not_null_violation then raise exception '이메일과 관리자 정보를 확인하세요.';
end $$;
create function public.admin_list() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform haru_private.operator();
 return (select coalesce(jsonb_agg(jsonb_build_object('email',email,'name',name,'joined',joined) order by joined,name,email),'[]') from (
  select email,name,false joined from public.enrollments where admin
  union all select u.email,t.name,true from public.team t join auth.users u on u.id=t.id where t.admin and not t.operator) a);
end $$;
create function public.cancel_admin_invite(address text) returns void language plpgsql security definer set search_path='' as $$
begin
 perform haru_private.operator();
 delete from public.enrollments where email=lower(btrim(address)) and admin;
 if not found then raise exception '이미 가입했거나 취소된 초대입니다.'; end if;
end $$;
revoke all on function haru_private.read_as(uuid,text),haru_private.operator() from public,anon,authenticated;
revoke all on function public.invite_admin(text,text,text,int),public.admin_list(),public.cancel_admin_invite(text) from public,anon;
grant execute on function public.invite_admin(text,text,text,int),public.admin_list(),public.cancel_admin_invite(text) to authenticated;
notify pgrst,'reload schema';
commit;
select 'HARU_OPERATOR_READY' as result;
