-- Run once in Supabase > SQL Editor
create table org(id int primary key default 1 check(id=1), name text not null, address text not null default '', phone text default '');
insert into org(name,address) values('Your Temple / Trust name','Address');
create table staff(user_id uuid primary key references auth.users(id), name text not null, role text not null check(role in('admin','staff')));
create table donors(id bigint generated always as identity primary key, name text not null check(length(trim(name))>1),
 mobile text unique check(mobile ~ '^[0-9]{10}$'), email text, address text, type text not null default 'Individual' check(type in('Individual','Organization','Anonymous')), created_at timestamptz default now());
create table purposes(id bigint generated always as identity primary key, name text not null unique);
insert into purposes(name) values('Temple maintenance'),('Annadanam'),('Education'),('Medical assistance'),('Building'),('Festival'),('General');
create table counters(fy int primary key, last int not null);
create table donations(id bigint generated always as identity primary key, request_id uuid not null unique, receipt_no text not null unique,
 donor_id bigint not null references donors, purpose_id bigint not null references purposes, amount numeric(12,2) not null check(amount>0),
 donated_on date not null, method text not null check(method in('Cash','UPI','Bank','Cheque')), ref text, remarks text,
 created_by uuid not null, created_at timestamptz default now(), cancelled_at timestamptz, cancelled_by uuid, cancel_reason text);
create unique index one_ref on donations(method, lower(ref)) where ref is not null and cancelled_at is null;
create table audit_log(id bigint generated always as identity primary key, user_id uuid, action text, donation_id bigint, detail text, at timestamptz default now());

create function my_role() returns text language sql stable security definer set search_path=public as
$$ select role from staff where user_id=auth.uid() $$;

create function create_donation(p_request uuid,p_donor bigint,p_purpose bigint,p_amount numeric,p_date date,p_method text,p_ref text,p_remarks text)
returns donations language plpgsql security definer set search_path=public as $$
declare d donations; y int; n int; r text := nullif(trim(p_ref),'');
begin
 if my_role() is null then raise exception 'Not authorised'; end if;
 select * into d from donations where request_id=p_request; if found then return d; end if;
 if p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2) then raise exception 'Invalid amount'; end if;
 if p_date is null or p_date>(now() at time zone 'Asia/Kolkata')::date then raise exception 'Date is missing or in the future'; end if;
 if p_method<>'Cash' and r is null then raise exception 'Reference number required'; end if;
 y := extract(year from p_date - interval '3 months');
 insert into counters as c values(y,1) on conflict(fy) do update set last=c.last+1 returning last into n;
 insert into donations(request_id,receipt_no,donor_id,purpose_id,amount,donated_on,method,ref,remarks,created_by)
 values(p_request, y||'-'||lpad(((y+1)%100)::text,2,'0')||'/'||lpad(n::text,greatest(5,length(n::text)),'0'),
  p_donor,p_purpose,p_amount,p_date,p_method,r,p_remarks,auth.uid()) returning * into d;
 insert into audit_log(user_id,action,donation_id,detail) values(auth.uid(),'create',d.id,d.receipt_no);
 return d;
end $$;

create function cancel_donation(p_id bigint,p_reason text) returns void language plpgsql security definer set search_path=public as $$
begin
 if my_role() is distinct from 'admin' then raise exception 'Only admin can cancel'; end if;
 if length(trim(coalesce(p_reason,'')))<5 then raise exception 'Reason required'; end if;
 update donations set cancelled_at=now(),cancelled_by=auth.uid(),cancel_reason=p_reason where id=p_id and cancelled_at is null;
 if not found then raise exception 'Not found or already cancelled'; end if;
 insert into audit_log(user_id,action,donation_id,detail) values(auth.uid(),'cancel',p_id,p_reason);
end $$;

alter table org enable row level security; alter table staff enable row level security; alter table donors enable row level security;
alter table purposes enable row level security; alter table counters enable row level security;
alter table donations enable row level security; alter table audit_log enable row level security;
create policy r on org for select using(my_role() is not null);
create policy w on org for update using(my_role()='admin');
create policy r on staff for select using(user_id=auth.uid());
create policy r on donors for select using(my_role() is not null);
create policy i on donors for insert with check(my_role() is not null);
create policy r on purposes for select using(my_role() is not null);
create policy i on purposes for insert with check(my_role()='admin');
create policy r on donations for select using(my_role() is not null);
create policy r on audit_log for select using(my_role()='admin');
grant usage on schema public to authenticated;
grant select,insert,update on all tables in schema public to authenticated;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
