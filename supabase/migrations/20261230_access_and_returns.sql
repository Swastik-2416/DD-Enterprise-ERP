begin;

alter table public.profiles add column if not exists avatar_url text,
  add column if not exists phone text, add column if not exists designation text;
alter table public.profiles alter column role set default 'accountant';

-- No authorization decisions are based on user-editable auth metadata.
create function public.erp_company() returns uuid language sql stable security definer
set search_path='' as $$
  select company_id from public.profiles where id=auth.uid() and is_active
$$;
create function public.erp_manager() returns boolean language sql stable security definer
set search_path='' as $$
  select exists(select from public.profiles where id=auth.uid() and is_active
    and company_id is not null and role='manager')
$$;
revoke all on function public.erp_company(), public.erp_manager() from public, anon;
grant execute on function public.erp_company(), public.erp_manager() to authenticated;

alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated;
grant select, update(full_name,phone,designation,avatar_url) on public.profiles to authenticated;
create policy profile_read on public.profiles for select to authenticated
  using (company_id=public.erp_company() and (id=auth.uid() or public.erp_manager()));
create policy profile_edit on public.profiles for update to authenticated
  using (id=auth.uid() and is_active) with check (id=auth.uid() and is_active and (avatar_url is null or
    (length(avatar_url)<100000 and avatar_url like 'data:image/jpeg;base64,%')));

create table public.staff_invitations(
  email text primary key check(email=lower(trim(email)) and email like '%_@_%._%'),
  full_name text not null check(length(trim(full_name))>0),
  company_id uuid not null references public.companies,
  invited_by uuid not null default auth.uid() references public.profiles,
  expires_at timestamptz not null default now()+interval '7 days'
);
alter table public.staff_invitations enable row level security;
revoke all on public.staff_invitations from public,anon,authenticated;
grant select,delete,insert(email,full_name,company_id) on public.staff_invitations to authenticated;
create policy manager_invites on public.staff_invitations to authenticated
  using(company_id=public.erp_company() and public.erp_manager())
  with check(company_id=public.erp_company() and public.erp_manager());

-- Claim only with the verified email from Auth. Never overwrite existing or disabled accounts.
create function public.claim_staff_invitation() returns boolean language plpgsql security definer
set search_path='' as $$
declare invite public.staff_invitations;
begin
  select i.* into invite from public.staff_invitations i join auth.users u on lower(u.email)=i.email
    join public.profiles p on p.id=i.invited_by and p.company_id=i.company_id
    where u.id=auth.uid() and u.email_confirmed_at is not null and i.expires_at>now()
    and p.role='manager' and p.is_active for update of i;
  if not found then return false; end if;
  insert into public.profiles(id,email,full_name,company_id,role,is_active)
    values(auth.uid(),invite.email,invite.full_name,invite.company_id,'accountant',true)
    on conflict(id) do nothing;
  if not found then return false; end if;
  delete from public.staff_invitations where email=invite.email;
  return true;
end $$;
create function public.set_staff_active(staff uuid, enabled boolean) returns void language plpgsql
security definer set search_path='' as $$
begin
  update public.profiles set is_active=enabled,updated_at=now()
    where id=staff and id<>auth.uid() and company_id=public.erp_company()
      and public.erp_manager() and role='accountant' and enabled is not null;
  if not found then raise exception 'Staff account unavailable'; end if;
  insert into public.audit_logs(company_id,table_name,row_id,action,new_data,performed_by)
    values(public.erp_company(),'profiles',staff,'UPDATE',jsonb_build_object('is_active',enabled),auth.uid());
end $$;
revoke all on function public.claim_staff_invitation(), public.set_staff_active(uuid,boolean) from public,anon;
grant execute on function public.claim_staff_invitation(), public.set_staff_active(uuid,boolean) to authenticated;

-- Direct tenant rows and child rows whose tenant is inherited from the parent.
do $$
declare t text; scope text;
begin
  foreach t in array array['companies','warehouses','units','item_categories','items','stock_balances',
    'boms','bom_lines','customers','suppliers','invoices','invoice_lines','purchase_invoices',
    'purchase_invoice_lines','production_orders','payments','stock_movements','audit_logs']
  loop
    if t='warehouses' and to_regclass('public.warehouses') is null then continue; end if;
    scope := case t
      when 'companies' then 'id=public.erp_company()'
      when 'stock_balances' then 'exists(select from public.items i where i.id=item_id)'
      when 'bom_lines' then 'exists(select from public.boms b where b.id=bom_id)'
      when 'invoice_lines' then 'exists(select from public.invoices i where i.id=invoice_id)'
      when 'purchase_invoice_lines' then 'exists(select from public.purchase_invoices i where i.id=invoice_id)'
      else 'company_id=public.erp_company()' end;
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('create policy tenant_read on public.%I for select to authenticated using (%s)',t,scope);
    if t='audit_logs' then
      grant insert on public.audit_logs to authenticated;
      create policy log_own_action on public.audit_logs for insert to authenticated
        with check(company_id=public.erp_company() and performed_by=auth.uid());
    else
      execute format('grant insert,update,delete on public.%I to authenticated',t);
      execute format('create policy manager_write on public.%I for all to authenticated
        using ((%s) and public.erp_manager()) with check ((%s) and public.erp_manager())',t,scope,scope);
    end if;
  end loop;
end $$;

create function public.guard_sales_status() returns trigger language plpgsql set search_path='' as $$
begin
  if new.document->>'status' in ('approved','posted') and not public.erp_manager() then
    raise insufficient_privilege;
  end if;
  return new;
end $$;
create trigger sales_status before insert or update on public.sales_documents
  for each row execute function public.guard_sales_status();

-- Accountants may convert documents to their own drafts, never approve or post.
create policy invoice_draft on public.invoices for insert to authenticated with check(
  company_id=public.erp_company() and created_by=auth.uid() and status='draft'
  and approved_by is null and paid_amount=0);
create policy invoice_draft_edit on public.invoices for update to authenticated
  using (company_id=public.erp_company() and created_by=auth.uid() and status='draft')
  with check(company_id=public.erp_company() and created_by=auth.uid() and status='draft'
    and approved_by is null and paid_amount=0);
create policy invoice_draft_lines on public.invoice_lines for insert to authenticated
  with check(exists(select from public.invoices i where i.id=invoice_id and i.status='draft'
    and i.created_by=auth.uid()));

-- A reference from another tenant must never become reachable through an owned row.
create function public.validate_erp_references() returns trigger language plpgsql
set search_path='' as $$
declare n int; key_id uuid; valid boolean;
begin
  for n in 0..tg_nargs/2-1 loop
    key_id := (to_jsonb(new)->>tg_argv[n*2])::uuid;
    if key_id is not null then
      execute format('select exists(select from public.%I where id=$1 and company_id=$2)',tg_argv[n*2+1])
        into valid using key_id,public.erp_company();
      if not valid then raise exception 'Invalid company reference'; end if;
    end if;
  end loop;
  return new;
end $$;
do $$
declare t text; args text;
begin
  for t,args in select * from (values
    ('items','''category_id'',''item_categories'',''unit_id'',''units'''),
    ('boms','''finished_good_id'',''items'''),
    ('bom_lines','''raw_material_id'',''items'',''unit_id'',''units'''),
    ('invoice_lines','''item_id'',''items'''),('purchase_invoice_lines','''item_id'',''items'''),
    ('invoices','''customer_id'',''customers'''),('purchase_invoices','''supplier_id'',''suppliers'''),
    ('payments','''customer_id'',''customers'',''supplier_id'',''suppliers'''),
    ('production_orders','''finished_good_id'',''items'',''bom_id'',''boms'''),
    ('stock_movements','''item_id'',''items''')) as refs(tbl,params)
  loop
    execute format('create trigger tenant_refs before insert or update on public.%I
      for each row when (auth.uid() is not null) execute function public.validate_erp_references(%s)',t,args);
  end loop;
end $$;

alter table public.invoices add column credited_amount numeric not null default 0;
create table public.sales_returns(
  id uuid primary key,
  number bigint generated always as identity unique,
  company_id uuid not null references public.companies,
  invoice_id uuid not null references public.invoices,
  line_id uuid not null references public.invoice_lines,
  item_id uuid not null references public.items,
  qty numeric not null check(qty>0),
  amount numeric not null,
  reason text not null,
  created_by uuid not null references public.profiles,
  created_at timestamptz not null default now()
);
alter table public.sales_returns enable row level security;
revoke all on public.sales_returns from public,anon,authenticated;
grant select on public.sales_returns to authenticated;
create policy returns_read on public.sales_returns for select to authenticated using(company_id=public.erp_company());

create function public.protect_credit() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.credited_amount <> coalesce((select sum(amount) from public.sales_returns where invoice_id=new.id),0)
    or (new.status<>'posted' and exists(select from public.sales_returns where invoice_id=new.id))
  then raise exception 'Invoices with credit notes cannot be cancelled or have credits edited'; end if;
  return new;
end $$;
create trigger credit_guard before insert or update on public.invoices for each row execute function public.protect_credit();

create function public.post_sales_return(request_id uuid, source_line uuid, quantity numeric, reason_text text)
returns bigint language plpgsql security definer set search_path='' as $$
declare
  inv public.invoices; line public.invoice_lines; returned numeric; credit numeric; note bigint;
  warehouse constant uuid := '00000000-0000-0000-0000-000000000001';
begin
  if not public.erp_manager() then raise insufficient_privilege; end if;
  select i.* into inv from public.invoices i join public.invoice_lines l on l.invoice_id=i.id
    where l.id=source_line and i.company_id=public.erp_company() and i.status='posted'
      and i.type<>'proforma' for update of i;
  if not found then raise exception 'Select a posted sales invoice'; end if;
  select * into line from public.invoice_lines where id=source_line and invoice_id=inv.id for update;
  if not found or not exists(select from public.items where id=line.item_id and company_id=inv.company_id and type<>'service')
     or quantity is null or quantity<=0 or nullif(trim(reason_text),'') is null
  then raise exception 'Check the item, return quantity and reason'; end if;
  select number into note from public.sales_returns where id=request_id and line_id=source_line and qty=quantity;
  if found then return note; end if;
  select coalesce(sum(qty),0) into returned from public.sales_returns where line_id=source_line;
  if returned+quantity>line.qty then raise exception 'Return exceeds remaining quantity. Refresh and retry.'; end if;
  credit := round(line.line_total*(returned+quantity)/line.qty,2)-round(line.line_total*returned/line.qty,2);
  insert into public.sales_returns(id,company_id,invoice_id,line_id,item_id,qty,amount,reason,created_by)
    values(request_id,inv.company_id,inv.id,line.id,line.item_id,quantity,credit,trim(reason_text),auth.uid())
    returning number into note;
  insert into public.stock_movements(company_id,item_id,warehouse_id,movement_type,qty,ref_doc_type,ref_doc_id,ref_doc_number,date,notes,created_by)
    values(inv.company_id,line.item_id,warehouse,'sale_return',quantity,'sales_return',request_id,'CN-'||note,current_date,reason_text,auth.uid());
  insert into public.stock_balances(item_id,warehouse_id,qty_on_hand) values(line.item_id,warehouse,quantity)
    on conflict(item_id,warehouse_id) do update set qty_on_hand=public.stock_balances.qty_on_hand+excluded.qty_on_hand,updated_at=now();
  update public.invoices set credited_amount=credited_amount+credit,updated_at=now() where id=inv.id;
  insert into public.audit_logs(company_id,table_name,row_id,action,new_data,performed_by)
    values(inv.company_id,'sales_returns',request_id,'INSERT',jsonb_build_object('invoice',inv.invoice_number,'amount',credit,'qty',quantity),auth.uid());
  return note;
end $$;
revoke all on function public.post_sales_return(uuid,uuid,numeric,text) from public,anon;
grant execute on function public.post_sales_return(uuid,uuid,numeric,text) to authenticated;
notify pgrst,'reload schema';
commit;
