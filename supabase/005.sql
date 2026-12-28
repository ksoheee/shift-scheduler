-- Apply after 004. Staff see which days are crowded, not the minimum headcount.
begin;
-- Same rule as requestProgress() in src/domain.ts.
create or replace function haru_private.crowded_days(p jsonb) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(d order by d),'[]'::jsonb) from (
  select d,count(*) size,count(*) filter(where asked) total,
   count(*) filter(where role='manager') managers,count(*) filter(where role='manager' and asked) away
  from generate_series(1,extract(day from ((p->>'month')||'-01')::date+interval '1 month - 1 day')::int) d
  cross join lateral (select e->>'role' role,coalesce(p->'requests'->(e->>'id')->'dates' @> jsonb_build_array(d),false) asked
   from jsonb_array_elements(p->'staff') e) s
  group by d) t
 where total>greatest(0,size-greatest(1,case when p->'mandatory' @> jsonb_build_array(d) then size else coalesce((p->'overrides'->>d::text)::int,(p->>'min')::int) end))
  or (managers>0 and managers=away)
$$;
create or replace function haru_private.read_as(actor uuid,m text) returns jsonb language plpgsql security definer set search_path='' as $$
declare me public.team; p jsonb; rev integer; req jsonb;
begin
 select * into strict me from public.team where id=actor;
 select body,version into p,rev from public.plans where month=m;
 if p->>'phase'='open' and (p->>'end')::date < (now() at time zone 'Asia/Seoul')::date then
  p:=jsonb_set(p,'{phase}','"closed"');
 end if;
 if p is not null and not me.admin then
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
 return jsonb_build_object('me',me.id,'admin',me.admin,'plan',p||jsonb_build_object('version',rev),
 'team',case when me.admin then (select jsonb_agg(to_jsonb(t)-'admin'-'admin_account' order by name) from public.team t where not exists(select from public.staff_access a where a.staff_id=t.id and a.disabled)) else '[]'::jsonb end);
end $$;
revoke all on function haru_private.crowded_days(jsonb),haru_private.read_as(uuid,text) from public,anon,authenticated;
commit;
select 'HARU_CROWDED_READY' as result;
