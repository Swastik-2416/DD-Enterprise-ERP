begin;

alter table public.production_orders add column output_date date, add column material_usage jsonb;
-- Recover only known dates. Current prices must never be applied to older batches.
update public.production_orders p set output_date=actual.day
from (
  select company_id,ref_doc_id,min(date) as day from public.stock_movements
  where movement_type='production_output' and ref_doc_type='production_order'
  group by company_id,ref_doc_id
) actual where p.id=actual.ref_doc_id and p.company_id=actual.company_id and p.status='posted';

drop function public.post_batch(uuid,numeric,jsonb,text,uuid);
create function public.post_batch(batch_id uuid, output_qty numeric, materials jsonb, remarks text,
  warehouse uuid, production_date date default (now() at time zone 'Asia/Kolkata')::date,
  operation text default 'post', expected_version timestamptz default null)
returns void language plpgsql security invoker set search_path='' as $$
declare
  batch public.production_orders;
  product uuid;
  usage_lines jsonb;
  shortage text;
begin
  if not public.erp_manager() then raise insufficient_privilege; end if;
  select * into batch from public.production_orders where id=batch_id and company_id=public.erp_company()
    for update;
  if not found or batch.status='cancelled' or operation is null or operation not in ('post','edit','cancel')
    or (operation='post' and batch.status<>'approved')
    or (operation='edit' and batch.status<>'posted')
    or (operation<>'post' and expected_version is null)
    or (expected_version is not null and batch.updated_at is distinct from expected_version)
    then raise exception 'Order changed or unavailable. Refresh before continuing.'; end if;
  if operation='cancel' and batch.status<>'posted' then
    update public.production_orders set status='cancelled',updated_at=clock_timestamp() where id=batch_id;
    return;
  end if;
  product := coalesce(batch.finished_good_id,(select finished_good_id from public.boms where id=batch.bom_id));
  if batch.status='posted' and (
    exists(select from public.stock_movements where company_id=batch.company_id and ref_doc_type='production_order'
      and ref_doc_id=batch_id and warehouse_id is distinct from warehouse)
    or (select sum(qty) from public.stock_movements where company_id=batch.company_id and ref_doc_type='production_order'
      and ref_doc_id=batch_id and item_id=product) is distinct from batch.actual_qty
    or not exists(select from public.stock_movements where company_id=batch.company_id and ref_doc_type='production_order'
      and ref_doc_id=batch_id and movement_type='production_consumption'))
    then raise exception 'This batch has incomplete stock history or uses another warehouse.'; end if;

  if operation<>'cancel' then
    if not exists(select from public.items where id=product and company_id=batch.company_id and type='finished_good')
       or coalesce(output_qty,0)<=0 or output_qty<>trunc(output_qty) or output_qty>='Infinity'::numeric
       or production_date is null or production_date>(now() at time zone 'Asia/Kolkata')::date
       or coalesce(jsonb_array_length(materials),0)=0
      then raise exception 'Check production date, good pieces and materials'; end if;

    -- Snapshot the same master rates and quantities used in the stock transaction.
    select jsonb_agg(to_jsonb(line)) into usage_lines from (
      select i.id,coalesce(old.name,i.name) as name,coalesce(old.unit,u.symbol,'') as unit,m.qty,
        coalesce(old.rate,i.purchase_rate) as rate,
        round(m.qty*coalesce(old.rate,i.purchase_rate),2) as amount
      from jsonb_to_recordset(materials) m(id uuid,qty numeric,rate numeric)
      join public.items i on i.id=m.id and i.company_id=batch.company_id
      left join jsonb_to_recordset(batch.material_usage) old(id uuid,name text,unit text,rate numeric) on old.id=m.id
      left join public.units u on u.id=i.unit_id
      where i.type in ('raw_material','consumable') and (i.is_active or old.id is not null)
        and m.qty>0 and m.qty<'Infinity'::numeric and coalesce(old.rate,i.purchase_rate)>0 and coalesce(old.rate,i.purchase_rate)<'Infinity'::numeric
        and (m.rate is null or m.rate=coalesce(old.rate,i.purchase_rate))
      order by i.id for share of i
    ) line;
    if coalesce(jsonb_array_length(usage_lines),0)<>jsonb_array_length(materials)
       or (select count(distinct value->>'id') from jsonb_array_elements(usage_lines))<>jsonb_array_length(materials)
      then raise exception 'Check material quantities and purchase rates. Refresh if a rate changed.'; end if;
  end if;

  -- Apply the desired stock position less the net movements already recorded.
  -- Cancelling targets zero. Keep earlier ledger entries intact.
  with changes as (
    select id,-qty as qty from jsonb_to_recordset(usage_lines) r(id uuid,qty numeric)
    union all select product,output_qty where operation<>'cancel'
    union all select item_id,-qty from public.stock_movements
      where batch.status='posted' and company_id=batch.company_id and ref_doc_type='production_order'
        and ref_doc_id=batch_id and warehouse_id=warehouse
  ), moves as (
    insert into public.stock_movements(company_id,item_id,warehouse_id,movement_type,qty,ref_doc_type,
      ref_doc_id,ref_doc_number,date,created_by,notes)
    select batch.company_id,m.id,warehouse,
      (case when operation<>'post' then 'adjustment' when m.id=product then 'production_output'
            else 'production_consumption' end)::public.movement_type,
      sum(m.qty),'production_order',batch.id,batch.order_number,
      case when operation='post' then production_date else (now() at time zone 'Asia/Kolkata')::date end,
      auth.uid(),case operation when 'cancel' then 'Production order cancelled' when 'edit' then 'Output corrected' end
    from changes m group by m.id having sum(m.qty)<>0 order by m.id
    returning item_id,warehouse_id,qty
  ), balances as (
    insert into public.stock_balances(item_id,warehouse_id,qty_on_hand)
    select item_id,warehouse_id,qty from moves order by item_id
    on conflict(item_id,warehouse_id) do update set
      qty_on_hand=public.stock_balances.qty_on_hand+excluded.qty_on_hand,updated_at=now()
    returning item_id,qty_on_hand
  )
  select i.name into shortage from balances b join public.items i on i.id=b.item_id
    where b.qty_on_hand<0 limit 1;
  if found then raise exception 'Insufficient stock for %. Check material usage.',shortage; end if;

  if operation='cancel' then
    update public.production_orders set status='cancelled',updated_at=clock_timestamp() where id=batch_id;
    return;
  end if;
  update public.production_orders set actual_qty=output_qty,status='posted',updated_at=clock_timestamp(),
    material_usage=usage_lines,output_date=production_date,
    notes=case when operation='edit' then nullif(trim(remarks),'')
      else concat_ws(' · ',notes,nullif(trim(remarks),'')) end where id=batch_id;
end $$;
revoke all on function public.post_batch(uuid,numeric,jsonb,text,uuid,date,text,timestamptz) from public,anon;
grant execute on function public.post_batch(uuid,numeric,jsonb,text,uuid,date,text,timestamptz) to authenticated;
commit;
