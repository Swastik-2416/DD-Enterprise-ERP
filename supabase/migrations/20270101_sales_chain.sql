begin;
alter table public.sales_documents drop constraint sales_documents_kind_check,
  add constraint sales_documents_kind_check check(kind in ('quotation','order','proforma','challan'));
alter table public.invoices add column billing_name text, add column billing_address text,
  add column shipping_address text, add column consignee_name text;
alter table public.invoice_lines add column source_key text;

-- Called under the same company lock as convert_sales_document.
create or replace function public.check_sales_balance(tenant uuid, source text)
returns void language plpgsql set search_path='' as $$
declare
  parent public.sales_documents%rowtype;
  line jsonb;
  billed numeric;
  sent numeric;
  capacity numeric;
begin
  select * into parent from public.sales_documents where company_id=tenant and id=source;
  if not found then return; end if;
  for line in select value from jsonb_array_elements(parent.document->'lines') loop
    select coalesce(sum((a->>'qty')::numeric),0) into billed
      from public.invoices i cross join lateral jsonb_array_elements(i.allocations) a
      where i.company_id=tenant and i.status <> 'cancelled' and a->>'key'=source||':'||(line->>'id');
    select coalesce(sum((l->>'dispatch_qty')::numeric),0) into sent
      from public.sales_documents d cross join lateral jsonb_array_elements(d.document->'lines') l
      where d.company_id=tenant and not d.archived and d.kind='challan'
        and d.document->>'status' in ('dispatched','delivered','signed_pod')
        and coalesce(d.document->>'source_id',source)=source
        and (d.document->>'source_id'=source or d.document->>'order_ref'=parent.number)
        and (l->>'source_line_id'=line->>'id' or
          (l->>'source_line_id' is null and l->>'item_id'=line->>'item_id'));
    capacity := case parent.kind when 'quotation' then (line->>'qty')::numeric
      when 'proforma' then (line->>'qty')::numeric
      when 'order' then (line->>'ordered_qty')::numeric else (line->>'dispatch_qty')::numeric
      - coalesce((parent.document->'prebill_return'->'quantities'->>(line->>'id'))::numeric,0) end;
    if billed+sent > capacity or ((parent.archived or parent.document->>'status' in ('converted','cancelled'))
       and billed+sent > 0) or (parent.kind='challan' and billed>0 and parent.document->>'status'='draft')
    then raise check_violation using message='Quantity already allocated. Refresh the sales register.'; end if;
  end loop;
end $$;
revoke all on function public.check_sales_balance(uuid,text) from public,anon,authenticated;

create or replace function public.save_sales_documents(tenant uuid, changes jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
  d jsonb;
  doc_kind text;
  doc_no text;
  prior public.sales_documents%rowtype;
  parent public.sales_documents%rowtype;
  archived_now boolean;
begin
  if not exists(select from public.profiles where id=auth.uid() and is_active and company_id=tenant)
    then raise insufficient_privilege using message='Active company membership required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(tenant::text,0));
  for d in select value from jsonb_array_elements(changes) loop
    doc_kind := case when d ? 'quote_number' then 'quotation' when d ? 'order_number' then 'order'
      when d->>'type'='proforma' then 'proforma' else 'challan' end;
    doc_no := coalesce(d->>'quote_number',d->>'order_number',d->>'challan_number',d->>'invoice_number');
    archived_now := coalesce((d->>'_archive')::boolean,false);
    if nullif(d->>'id','') is null or nullif(d->>'status','') is null or coalesce(jsonb_array_length(d->'lines'),0)=0
      then raise check_violation using message='Incomplete sales document'; end if;
    select * into prior from public.sales_documents where company_id=tenant and id=d->>'id';
    if coalesce(prior.revision,0) <> coalesce((d->>'_revision')::integer,0) or prior.archived
       or prior.kind <> doc_kind or prior.number <> doc_no
      then raise serialization_failure using message='Document changed on another device. Reopen before saving.'; end if;
    if prior.id is not null and
       (prior.document->>'order_id' is distinct from d->>'order_id' or
        prior.document->>'source_id' is distinct from d->>'source_id' or
        (prior.document ? 'quote_ref' and prior.document->>'quote_ref' is distinct from d->>'quote_ref'))
      then raise check_violation using message='The source document cannot be changed'; end if;
    if d->'prebill_return' is distinct from prior.document->'prebill_return' and not public.erp_manager()
      then raise insufficient_privilege using message='Only managers can change sales returns'; end if;
    -- Allow proof of delivery updates without rewriting an invoiced dispatch.
    if prior.id is not null and not (doc_kind='challan' and not archived_now
        and d->>'status' in ('delivered','signed_pod') and d-'_revision'-'status'=prior.document-'status') then
      if exists(select from public.sales_documents s where s.company_id=tenant and not s.archived
           and (s.document->>'source_id'=prior.id or s.document->>'order_id'=prior.id
             or s.document->>'order_ref'=doc_no or s.document->>'quote_ref'=doc_no))
         or exists(select from public.invoices i cross join lateral jsonb_array_elements(i.allocations) a
           where i.company_id=tenant and i.status<>'cancelled' and split_part(a->>'key',':',1)=prior.id)
         or exists(select from public.invoices i where i.company_id=tenant and i.status<>'cancelled'
           and i.invoice_number=trim(prior.document->>'invoice_ref'))
        then raise check_violation using message='Remove the linked sales document first'; end if;
      if prior.document ? 'prebill_return' and (archived_now or
          d-'_revision'-'prebill_return' is distinct from prior.document-'prebill_return')
        then raise check_violation using message='Remove the sales return first'; end if;
    end if;
    if doc_kind='order' and not archived_now and exists(select from public.sales_documents other
        where other.company_id=tenant and other.kind='order' and other.id<>d->>'id' and not other.archived
        and other.document->>'quote_ref'=d->>'quote_ref' and exists(select from public.sales_documents q
          where q.company_id=tenant and q.kind='quotation' and q.number=d->>'quote_ref'))
      then raise check_violation using message='This quotation already has a sales order'; end if;
    if doc_kind='order' and exists(select from public.sales_documents q where q.company_id=tenant
       and q.kind='quotation' and q.number=d->>'quote_ref' and q.archived)
      then raise check_violation using message='Quotation already removed'; end if;
    if doc_kind='proforma' and d ? 'order_id' and not archived_now then
      select * into parent from public.sales_documents where company_id=tenant and id=d->>'order_id'
        and kind='order' and not archived and document->>'status'<>'cancelled';
      if parent.id is null or parent.document->>'customer_id'<>d->>'customer_id'
        or exists(select from public.sales_documents s where s.company_id=tenant and not s.archived
          and s.id<>d->>'id' and (s.document->>'order_id'=parent.id or s.document->>'source_id'=parent.id
            or s.document->>'order_ref'=parent.number))
        or jsonb_array_length(d->'lines')<>jsonb_array_length(parent.document->'lines')
        or exists(select from jsonb_array_elements(parent.document->'lines') l where not exists
          (select from jsonb_array_elements(d->'lines') p where p->>'id'=l->>'id'
            and p->>'item_id'=l->>'item_id' and (p->>'qty')::numeric=(l->>'ordered_qty')::numeric))
        then raise check_violation using message='Check the order, items and quantities before creating the proforma'; end if;
    end if;
    if d ? 'prebill_return' and (doc_kind<>'challan' or d->>'status' not in ('dispatched','delivered','signed_pod')
       or (d->'prebill_return'->>'date')::date is null or (d->'prebill_return'->>'date')::date < (d->>'date')::date
       or nullif(trim(d->'prebill_return'->>'reason'),'') is null
       or not exists(select from jsonb_each_text(d->'prebill_return'->'quantities') where value::numeric>0)
       or exists(select from jsonb_each_text(d->'prebill_return'->'quantities') r where not exists
          (select from jsonb_array_elements(d->'lines') l where l->>'id'=r.key and
            r.value::numeric between 0 and (l->>'dispatch_qty')::numeric)))
      then raise check_violation using message='Check returned quantities and reason'; end if;
    if doc_kind='challan' then
      select * into parent from public.sales_documents where company_id=tenant and kind<>'challan'
        and (case when d ? 'source_id' then id=d->>'source_id' else number=d->>'order_ref' end);
      if exists(select from public.sales_documents s where s.company_id=tenant and not s.archived
          and s.document->>'order_id'=parent.id)
        or (parent.id is null and d ? 'source_id') or parent.archived or parent.document->>'status' in ('cancelled','converted')
        or (nullif(parent.document->>'customer_id','') is not null and parent.document->>'customer_id'<>d->>'customer_id')
        or exists(select from jsonb_array_elements(d->'lines') l where coalesce((l->>'dispatch_qty')::numeric,0)<=0
          or (parent.id is not null and not exists(select from jsonb_array_elements(parent.document->'lines') p
            where p->>'item_id'=l->>'item_id' and (l->>'source_line_id' is null or p->>'id'=l->>'source_line_id'))))
        then raise check_violation using message='Check the source, customer and dispatch quantities'; end if;
    end if;
    insert into public.sales_documents(company_id,id,kind,number,document,archived,updated_by)
      values(tenant,d->>'id',doc_kind,doc_no,d-'_revision'-'_archive',archived_now,auth.uid())
      on conflict(company_id,id) do update set document=excluded.document, archived=excluded.archived,
        updated_at=now(),updated_by=auth.uid(),revision=prior.revision+1;
    perform public.check_sales_balance(tenant,d->>'id');
    if doc_kind='challan' then perform public.check_sales_balance(tenant,parent.id); end if;
  end loop;
end $$;
revoke all on function public.save_sales_documents(uuid,jsonb) from public,anon;
grant execute on function public.save_sales_documents(uuid,jsonb) to authenticated;

create or replace function public.check_invoice_allocations()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  a jsonb;
  src text;
begin
  if new.allocations is null or new.status='cancelled' then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.company_id::text,0));
  for a in select value from jsonb_array_elements(new.allocations) loop
    src := split_part(a->>'key',':',1);
    if exists(select from public.sales_documents where company_id=new.company_id and id=src) then
      if not exists(select from public.sales_documents d cross join lateral jsonb_array_elements(d.document->'lines') l
        where d.company_id=new.company_id and d.id=src and not d.archived
          and src||':'||(l->>'id')=a->>'key' and d.kind in ('quotation','proforma','challan')
          and coalesce(nullif(d.document->>'customer_id',''),new.customer_id::text)=new.customer_id::text)
        then raise check_violation using message='Invalid invoice source'; end if;
      perform public.check_sales_balance(new.company_id,src);
    end if;
  end loop;
  return new;
end $$;
revoke all on function public.check_invoice_allocations() from public,anon,authenticated;

create or replace function convert_sales_document(header jsonb, entries jsonb, previous jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  company uuid;
  invoice uuid;
  entry jsonb;
  billed numeric;
  kind invoice_type := (header->>'type')::invoice_type;
begin
  select company_id into company from profiles where id=auth.uid() and is_active;
  if company is null or company is distinct from (header->>'company_id')::uuid
     or not exists (select from customers where id=(header->>'customer_id')::uuid and company_id=company)
  then raise exception 'Choose an active company customer'; end if;
  perform pg_advisory_xact_lock(hashtextextended(company::text,0));
  if kind not in ('gst','non_gst') or coalesce(jsonb_array_length(entries),0)=0
     or exists(select from invoices where company_id=company and invoice_number=header->>'invoice_number')
  then raise exception 'Check invoice number, type and lines'; end if;

  for entry in select value from jsonb_array_elements(entries) loop
    select coalesce(sum((a->>'qty')::numeric),0) into billed
    from invoices i cross join lateral jsonb_array_elements(i.allocations) a
    where i.company_id=company and i.status <> 'cancelled' and a->>'key'=entry->>'source_key';
    if billed is distinct from (select (v->>'used')::numeric from jsonb_array_elements(previous) v
                                where v->>'key'=entry->>'source_key')
       or (entry->>'qty')::numeric > (entry->>'available_qty')::numeric
       or (entry->>'qty')::numeric <= 0 or (entry->>'rate')::numeric < 0
       or not exists(select from items where id=(entry->>'item_id')::uuid and company_id=company)
    then raise exception 'Check items and reload the remaining quantities'; end if;
  end loop;

  insert into invoices(company_id, invoice_number, type, customer_id, date, due_date, notes, created_by, billing_name,billing_address,consignee_name,shipping_address,allocations)
  values(company,header->>'invoice_number',kind,(header->>'customer_id')::uuid,
    (header->>'date')::date,(header->>'due_date')::date,header->>'notes',auth.uid(),
    header->>'billing_name',header->>'billing_address',header->>'consignee_name',header->>'shipping_address',
    (select jsonb_agg(jsonb_build_object('key',v->>'source_key','qty',v->'qty')) from jsonb_array_elements(entries) v))
  returning id into invoice;

  insert into invoice_lines(invoice_id,source_key,item_id,description,qty,rate,taxable_amount,gst_rate,cgst_amount,sgst_amount,line_total)
  select invoice,source_key,item_id,description,qty,rate,qty*rate,gst_rate,
    qty*rate*gst_rate/200,qty*rate*gst_rate/200,qty*rate*(1+gst_rate/100)
  from jsonb_to_recordset(entries) as l(source_key text,item_id uuid, description text, qty numeric, rate numeric, gst_rate numeric);

  update invoices set (taxable_amount,cgst_amount,sgst_amount,total_amount) =
    (select sum(taxable_amount),sum(cgst_amount),sum(sgst_amount),sum(line_total) from invoice_lines where invoice_id=invoice)
  where id=invoice;
  return invoice;
end $$;

-- Change stock, movement history and invoice status in the same transaction.
create function public.change_sales_invoice_status(target uuid, expected document_status,
  next_status document_status, version timestamptz)
returns void language plpgsql security invoker set search_path=public as $$
declare
  inv invoices;
  warehouse constant uuid := '00000000-0000-0000-0000-000000000001';
begin
  if not erp_manager() then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtextextended(erp_company()::text,0));
  select * into inv from invoices where company_id=erp_company() and id=target for update;
  if not found or inv.status is distinct from expected or inv.updated_at is distinct from version
     or expected='cancelled' or not (next_status='cancelled' or (next_status='posted' and expected='approved')
       or (next_status='draft' and expected='posted'))
    then raise exception 'Invoice changed. Refresh and check its status.'; end if;
  if inv.paid_amount>0 or inv.credited_amount>0 or exists(select from sales_returns where invoice_id=target)
    then raise exception 'Resolve linked receipts and credit notes first'; end if;
  if inv.type<>'proforma' and (expected='posted' or next_status='posted') then
    with moves as (
      insert into stock_movements(company_id,item_id,warehouse_id,movement_type,qty,ref_doc_type,
        ref_doc_id,ref_doc_number,date,created_by)
      select inv.company_id,item_id,warehouse,
        (case when next_status='posted' then 'sale' else 'adjustment' end)::movement_type,
        case when next_status='posted' then -qty else qty end,'invoice',target,inv.invoice_number,
        case when next_status='posted' then inv.date else current_date end,auth.uid()
      from invoice_lines where invoice_id=target returning item_id,qty
    )
    insert into stock_balances(item_id,warehouse_id,qty_on_hand)
      select item_id,warehouse,sum(qty) from moves group by item_id
      on conflict(item_id,warehouse_id) do update set qty_on_hand=stock_balances.qty_on_hand+excluded.qty_on_hand,
        updated_at=now();
  end if;
  update invoices set status=next_status,updated_at=clock_timestamp() where id=target;
end $$;

create function public.revise_sales_invoice(header jsonb,entries jsonb)
returns void language plpgsql security invoker set search_path=public as $$
declare
  invoice uuid := (header->>'id')::uuid;
  inv invoices;
  legacy boolean;
begin
  if not erp_manager() then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtextextended(erp_company()::text,0));
  select * into inv from invoices where id=invoice and company_id=erp_company() for update;
  if not found or inv.updated_at is distinct from (header->>'updated_at')::timestamptz or inv.status='cancelled'
    or inv.paid_amount>0 or inv.credited_amount>0 or exists(select from sales_returns where invoice_id=invoice)
    or (inv.type='proforma') is distinct from (header->>'type'='proforma')
    or exists(select from invoices i cross join lateral jsonb_array_elements(i.allocations) a
      where i.company_id=inv.company_id and i.status<>'cancelled' and split_part(a->>'key',':',1)=invoice::text)
    then raise exception 'Invoice changed or has linked transactions. Refresh before editing.'; end if;
  if coalesce(jsonb_array_length(entries),0)=0 or exists(select from jsonb_array_elements(entries) e
    where coalesce((e->>'qty')::numeric,0)<=0 or (e->>'rate')::numeric<0 or (e->>'gst_rate')::numeric<0
      or not exists(select from items where company_id=inv.company_id and id=(e->>'item_id')::uuid))
    then raise exception 'Check items, quantities and rates'; end if;
  if jsonb_array_length(inv.allocations)>0 then
    legacy := exists(select from invoice_lines where invoice_id=invoice and source_key is null);
    if inv.customer_id is distinct from (header->>'customer_id')::uuid
      or (legacy and jsonb_array_length(entries)<>(select count(*) from invoice_lines where invoice_id=invoice))
      or jsonb_array_length(entries)<>(select count(distinct e->>'id') from jsonb_array_elements(entries) e)
      or exists(select from jsonb_array_elements(entries) e where not exists(
        select from invoice_lines l where l.invoice_id=invoice and l.id::text=e->>'id'
          and l.item_id::text=e->>'item_id' and l.source_key is not distinct from e->>'source_key'
          and (not legacy or l.qty=(e->>'qty')::numeric)))
      then raise exception 'Check linked invoice lines'; end if;
    if not legacy then
      select jsonb_agg(jsonb_build_object('key',e->>'source_key','qty',e->'qty'))
        into inv.allocations from jsonb_array_elements(entries) e;
    end if;
  end if;
  if inv.status='posted' then
    perform change_sales_invoice_status(invoice,inv.status,'draft',inv.updated_at);
  end if;
  update invoices set type=(header->>'type')::invoice_type,customer_id=(header->>'customer_id')::uuid,
    date=(header->>'date')::date,due_date=(header->>'due_date')::date,notes=header->>'notes',
    billing_name=header->>'billing_name',billing_address=header->>'billing_address',
    consignee_name=header->>'consignee_name',shipping_address=header->>'shipping_address',
    status='draft',approved_by=null,allocations=inv.allocations,updated_at=clock_timestamp()
    where id=invoice;
  delete from invoice_lines where invoice_id=invoice;
  insert into invoice_lines(invoice_id,source_key,item_id,description,qty,rate,taxable_amount,gst_rate,cgst_amount,sgst_amount,line_total)
  select invoice,source_key,item_id,description,qty,rate,qty*rate,gst_rate,
    qty*rate*gst_rate/200,qty*rate*gst_rate/200,qty*rate*(1+gst_rate/100)
  from jsonb_to_recordset(entries) as l(source_key text,item_id uuid, description text, qty numeric, rate numeric, gst_rate numeric);

  update invoices set (taxable_amount,cgst_amount,sgst_amount,total_amount) =
    (select sum(taxable_amount),sum(cgst_amount),sum(sgst_amount),sum(line_total) from invoice_lines where invoice_id=invoice)
  where id=invoice;
end $$;

revoke all on function public.change_sales_invoice_status(uuid,document_status,document_status,timestamptz),
 public.revise_sales_invoice(jsonb,jsonb) from public,anon;
grant execute on function public.change_sales_invoice_status(uuid,document_status,document_status,timestamptz),
 public.revise_sales_invoice(jsonb,jsonb) to authenticated;
commit;
