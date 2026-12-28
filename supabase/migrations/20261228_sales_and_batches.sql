begin;

alter table invoices add column if not exists allocations jsonb;
alter table production_orders add column if not exists finished_good_id uuid references items(id);

-- The source documents are browser-local. Serialize linked invoice creation
-- and reject stale balances if another invoice was saved during review.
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

  insert into invoices(company_id, invoice_number, type, customer_id, date, due_date, notes, created_by, allocations)
  values(company,header->>'invoice_number',kind,(header->>'customer_id')::uuid,
    (header->>'date')::date,(header->>'due_date')::date,header->>'notes',auth.uid(),
    (select jsonb_agg(jsonb_build_object('key',v->>'source_key','qty',v->'qty')) from jsonb_array_elements(entries) v))
  returning id into invoice;

  insert into invoice_lines(invoice_id,item_id,description,qty,rate,taxable_amount,gst_rate,cgst_amount,sgst_amount,line_total)
  select invoice,item_id,description,qty,rate,qty*rate,gst_rate,
    qty*rate*gst_rate/200,qty*rate*gst_rate/200,qty*rate*(1+gst_rate/100)
  from jsonb_to_recordset(entries) as l(item_id uuid, description text, qty numeric, rate numeric, gst_rate numeric);

  update invoices set (taxable_amount,cgst_amount,sgst_amount,total_amount) =
    (select sum(taxable_amount),sum(cgst_amount),sum(sgst_amount),sum(line_total) from invoice_lines where invoice_id=invoice)
  where id=invoice;
  return invoice;
end $$;

create or replace function post_batch(batch_id uuid, output_qty numeric, materials jsonb, remarks text, warehouse uuid)
returns void language plpgsql security invoker set search_path = public as $$
declare
  batch production_orders%rowtype;
  product uuid;
begin
  select * into batch from production_orders where id=batch_id and status='approved' for update;
  if not found or not exists (select from profiles where id=auth.uid() and is_active
      and company_id=batch.company_id and role='manager')
  then raise exception 'Batch is unavailable or already posted'; end if;
  product := coalesce(batch.finished_good_id,(select finished_good_id from boms where id=batch.bom_id));
  if not exists(select from items where id=product and company_id=batch.company_id and type='finished_good')
     or coalesce(output_qty,0)<=0 or coalesce(jsonb_array_length(materials),0)=0
     or exists(select from jsonb_to_recordset(materials) m(id uuid, qty numeric)
               left join items i on i.id=m.id and i.company_id=batch.company_id and i.type in ('raw_material','consumable')
               where i.id is null or coalesce(m.qty,0)<=0)
  then raise exception 'Check output and material quantities'; end if;

  with movements as (
    insert into stock_movements(company_id,item_id,warehouse_id,movement_type,qty,ref_doc_type,ref_doc_id,
                                ref_doc_number,date,created_by)
    select batch.company_id,m.id,warehouse,
      case when m.id=product then 'production_output' else 'production_consumption' end::movement_type,
      m.qty,'production_order',batch.id,batch.order_number,current_date,auth.uid()
    from (select id,-sum(qty) qty from jsonb_to_recordset(materials) r(id uuid,qty numeric) group by id
          union all select product,output_qty) m order by m.id
    returning item_id,warehouse_id,qty
  )
  insert into stock_balances(item_id,warehouse_id,qty_on_hand)
  select item_id,warehouse_id,qty from movements
  on conflict(item_id,warehouse_id) do update set qty_on_hand=stock_balances.qty_on_hand+excluded.qty_on_hand,updated_at=now();

  update production_orders set actual_qty=output_qty,status='posted',updated_at=now(),
    notes=concat_ws(' · ',notes,nullif(trim(remarks),'')) where id=batch_id;
end $$;
commit;
