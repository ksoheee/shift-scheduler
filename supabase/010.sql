-- Apply after 009. Admins create one-time sign-up links; the operator only makes the first one.
begin;
create table public.admin_links(hash bytea primary key,expires_at timestamptz not null);
alter table public.admin_links enable row level security;
revoke all on public.admin_links from public,anon,authenticated;
drop function public.invite_admin(text,text,text,int),public.admin_list(),public.cancel_admin_invite(text),haru_private.operator();

-- 사전 등록한 이메일은 새 DB의 첫 관리자(운영자)에게만 쓴다.
create or replace function public.claim_membership() returns boolean
language plpgsql security definer set search_path='' as $$
declare account uuid:=auth.uid(); addr text; entry public.enrollments;
begin
 if account is null then return false; end if;
 if exists(select from public.team where id=account and admin) then return true; end if;
 if exists(select from public.team where operator) then return false; end if;
 select lower(btrim(email)) into addr from auth.users where id=account and email_confirmed_at is not null;
 if addr is null then return false; end if;
 delete from public.enrollments where email=addr and admin returning * into entry;
 if not found then return false; end if;
 insert into public.team(id,name,role,quota,admin,operator) values(account,entry.name,entry.role,entry.quota,true,true);
 return true;
end $$;

create function haru_private.can_link() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.team me where me.id=auth.uid() and me.admin
  and (not me.operator or not exists(select from public.team where admin and not operator)))
$$;
create function public.admin_status() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform haru_private.boss();
 return jsonb_build_object('can',haru_private.can_link(),
  'links',(select count(*) from public.admin_links where expires_at>now()),
  'admins',(select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'email',u.email) order by t.name,t.id),'[]')
   from public.team t join auth.users u on u.id=t.id where t.admin and not t.operator));
end $$;
create function public.create_admin_link() returns text language plpgsql security definer set search_path='' as $$
declare k text:=haru_private.secret();
begin
 if not haru_private.can_link() then raise exception '관리자 가입 링크는 관리자가 만들 수 있습니다.'; end if;
 delete from public.admin_links where expires_at<=now();
 insert into public.admin_links values(sha256(convert_to(k,'UTF8')),now()+interval '7 days');
 return k;
end $$;
create function public.cancel_admin_links() returns void language plpgsql security definer set search_path='' as $$
begin
 if not haru_private.can_link() then raise exception '관리자 가입 링크는 관리자가 취소할 수 있습니다.'; end if;
 delete from public.admin_links;
end $$;
create function public.use_admin_link(token text,employee_name text) returns void language plpgsql security definer set search_path='' as $$
declare account uuid:=auth.uid(); called text:=btrim(employee_name);
begin
 if exists(select from public.team where id=account and admin) then return; end if;
 if not exists(select from auth.users where id=account and email_confirmed_at is not null) then raise exception '메일함에서 이메일 인증을 먼저 완료해 주세요.'; end if;
 if called is null or length(called) not between 1 and 50 then raise exception '이름을 확인하세요.'; end if;
 delete from public.admin_links where hash=sha256(convert_to(token,'UTF8')) and expires_at>now();
 if not found then
  -- 같은 계정의 동시 요청이 먼저 가입을 마쳤을 수 있다.
  if exists(select from public.team where id=account and admin) then return; end if;
  raise exception '이미 사용했거나 만료된 가입 링크입니다. 새 링크를 받아 연 뒤 로그인하세요.';
 end if;
 insert into public.team(id,name,role,quota,admin) values(account,called,'manager',4,true);
end $$;
revoke all on function haru_private.can_link() from public,anon,authenticated;
revoke all on function public.admin_status(),public.create_admin_link(),public.cancel_admin_links(),public.use_admin_link(text,text) from public,anon;
grant execute on function public.admin_status(),public.create_admin_link(),public.cancel_admin_links(),public.use_admin_link(text,text) to authenticated;
notify pgrst,'reload schema';
commit;
select 'HARU_ADMIN_LINKS_READY' as result;
