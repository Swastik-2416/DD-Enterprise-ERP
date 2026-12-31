begin;
alter table public.purchase_invoices add column purchase_order_id text;
create unique index active_order_bill on public.purchase_invoices(company_id,purchase_order_id)
  where purchase_order_id is not null and status <> 'cancelled';

-- A pre-billing return is linked to the order, not a posted debit note.
create table public.purchase_order_returns (
  company_id uuid not null references public.companies,
  order_id text not null,
  source_order jsonb not null,
  quantities jsonb not null,
  reason text not null check (length(trim(reason))>0),
  date date not null,
  revision uuid not null default gen_random_uuid(),
  primary key (company_id,order_id)
);
alter table public.purchase_order_returns enable row level security;
grant select,insert,update,delete on public.purchase_order_returns to authenticated;
create policy manage_order_returns on public.purchase_order_returns for all to authenticated
  using (company_id=public.erp_company() and public.erp_manager())
  with check (company_id=public.erp_company() and public.erp_manager());

alter table public.purchase_invoices add column order_return_revision uuid;
create function public.guard_purchase_source() returns trigger language plpgsql set search_path='' as $$
declare
  tenant uuid;
  source text;
begin
  if tg_table_name='purchase_invoices' then
    if new.purchase_order_id is null then return new; end if;
    perform pg_advisory_xact_lock(hashtextextended(new.company_id::text||new.purchase_order_id,0));
    if new.order_return_revision is distinct from (select revision from public.purchase_order_returns
      where company_id=new.company_id and order_id=new.purchase_order_id)
      then raise exception 'Returns changed. Reopen the purchase order before billing.'; end if;
    return new;
  end if;
  if tg_op='DELETE' then tenant:=old.company_id; source:=old.order_id;
  else tenant:=new.company_id; source:=new.order_id; end if;
  perform pg_advisory_xact_lock(hashtextextended(tenant::text||source,0));
  if exists(select from public.purchase_invoices where company_id=tenant and purchase_order_id=source and status<>'cancelled')
    then raise exception 'Delete the linked invoice before changing this return.'; end if;
  if tg_op='DELETE' then return old; end if;
  if tg_op='UPDATE' and (old.order_id<>source or old.source_order<>new.source_order)
    then raise exception 'The source order cannot be changed.'; end if;
  if new.source_order->>'id' is distinct from source
    or not exists(select from public.suppliers where company_id=tenant and id=(new.source_order->>'supplier_id')::uuid)
    or not exists(select from jsonb_each_text(new.quantities) where value::numeric>0)
    or exists(select from jsonb_each_text(new.quantities) r where not exists(
      select from jsonb_array_elements(new.source_order->'lines') l where l->>'id'=r.key
      and r.value::numeric between 0 and (l->>'qty')::numeric))
    then raise exception 'Check the order and returned quantities.'; end if;
  new.revision:=gen_random_uuid();
  return new;
end $$;
create trigger protect_order_return before insert or update or delete on public.purchase_order_returns
  for each row execute function public.guard_purchase_source();
create trigger check_order_return before insert on public.purchase_invoices
  for each row execute function public.guard_purchase_source();

-- Preserve voucher numbers and history. Serialize posting, payment and reversal on the bill.
create function public.change_purchase_invoice_status(target uuid, expected public.document_status,
  next_status public.document_status, version timestamptz)
returns void language plpgsql security invoker set search_path='' as $$
declare
  bill public.purchase_invoices;
  warehouse constant uuid := '00000000-0000-0000-0000-000000000001';
begin
  if not public.erp_manager() then raise insufficient_privilege; end if;
  select * into bill from public.purchase_invoices where id=target and company_id=public.erp_company() for update;
  if not found or bill.status is distinct from expected or bill.updated_at is distinct from version
    or expected='cancelled' or next_status is null
    or not (next_status='cancelled' or (expected='approved' and next_status='posted'))
    then raise exception 'Bill changed. Refresh the purchase register.'; end if;
  if bill.paid_amount>0 then raise exception 'Cancel linked vendor payments first.'; end if;
  if next_status='posted' and not exists(select from public.purchase_invoice_lines where invoice_id=target)
    then raise exception 'Add items before posting.'; end if;
  if expected='posted' or next_status='posted' then
    with moves as (
      insert into public.stock_movements(company_id,item_id,warehouse_id,movement_type,qty,
        ref_doc_type,ref_doc_id,ref_doc_number,date,created_by,notes)
      select bill.company_id,item_id,warehouse,
        (case when next_status='posted' then 'purchase' else 'adjustment' end)::public.movement_type,
        case when next_status='posted' then qty else -qty end,'purchase_invoice',target,bill.invoice_number,
        case when next_status='posted' then bill.date else current_date end,auth.uid(),
        case when next_status='posted' then 'Purchase receipt' else 'Purchase invoice reversal' end
      from public.purchase_invoice_lines where invoice_id=target and qty>0 returning item_id,qty
    )
    insert into public.stock_balances(item_id,warehouse_id,qty_on_hand)
      select item_id,warehouse,sum(qty) from moves group by item_id
      on conflict(item_id,warehouse_id) do update set
        qty_on_hand=public.stock_balances.qty_on_hand+excluded.qty_on_hand,updated_at=now();
  end if;
  update public.purchase_invoices set status=next_status,updated_at=clock_timestamp() where id=target;
end $$;
revoke all on function public.change_purchase_invoice_status(uuid,public.document_status,public.document_status,timestamptz) from public,anon;
grant execute on function public.change_purchase_invoice_status(uuid,public.document_status,public.document_status,timestamptz) to authenticated;
commit;
