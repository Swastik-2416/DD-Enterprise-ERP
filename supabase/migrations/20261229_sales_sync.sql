begin;

-- Preserve the complete document, including printed addresses, terms, line IDs and fleet details.
create table public.sales_documents (
  company_id uuid not null references public.companies(id),
  id text not null,
  kind text not null check (kind in ('quotation','order','challan')),
  number text not null check (length(trim(number)) > 0),
  document jsonb not null,
  revision integer not null default 1,
  archived boolean not null default false,
  updated_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default now(),
  primary key(company_id,id),
  unique(company_id,number)
);
alter table public.sales_documents enable row level security;
revoke all on public.sales_documents from public, anon, authenticated;
grant select on public.sales_documents to authenticated;
create policy company_sales_read on public.sales_documents for select to authenticated
using (exists (select from public.profiles p where p.id=auth.uid() and p.is_active
  and p.company_id=sales_documents.company_id));

-- Called under the same company lock as convert_sales_document.
create function public.check_sales_balance(tenant uuid, source text)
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
      when 'order' then (line->>'ordered_qty')::numeric else (line->>'dispatch_qty')::numeric end;
    if billed+sent > capacity or ((parent.archived or parent.document->>'status' in ('converted','cancelled'))
       and billed+sent > 0) or (parent.kind='challan' and billed>0 and parent.document->>'status'='draft')
    then raise check_violation using message='Quantity already allocated. Refresh the sales register.'; end if;
  end loop;
end $$;
revoke all on function public.check_sales_balance(uuid,text) from public,anon,authenticated;

create function public.save_sales_documents(tenant uuid, changes jsonb)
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
    doc_kind := case when d ? 'quote_number' then 'quotation' when d ? 'order_number' then 'order' else 'challan' end;
    doc_no := coalesce(d->>'quote_number',d->>'order_number',d->>'challan_number');
    archived_now := coalesce((d->>'_archive')::boolean,false);
    if nullif(d->>'id','') is null or nullif(d->>'status','') is null or coalesce(jsonb_array_length(d->'lines'),0)=0
      then raise check_violation using message='Incomplete sales document'; end if;
    select * into prior from public.sales_documents where company_id=tenant and id=d->>'id';
    if coalesce(prior.revision,0) <> coalesce((d->>'_revision')::integer,0) or prior.archived
       or prior.kind <> doc_kind or prior.number <> doc_no
      then raise serialization_failure using message='Document changed on another device. Reopen before saving.'; end if;
    if prior.kind='challan' and prior.document->>'status'<>'draft' and
       (archived_now or (d-'_revision'-'status') is distinct from (prior.document-'status'))
      then raise check_violation using message='Issued challans cannot be rewritten'; end if;
    if doc_kind <> 'challan' and (archived_now or prior.document->'lines' is distinct from d->'lines') and
       exists(select from public.sales_documents s where s.company_id=tenant and not s.archived
        and (s.document->>'source_id'=d->>'id' or s.document->>'order_ref'=doc_no or s.document->>'quote_ref'=doc_no))
       and (archived_now or prior.document->>'customer_id' is distinct from d->>'customer_id'
         or exists(select from jsonb_array_elements(prior.document->'lines') l where not exists
           (select from jsonb_array_elements(d->'lines') n where n->>'id'=l->>'id' and n->>'item_id'=l->>'item_id')))
      then raise check_violation using message='Linked documents depend on this record'; end if;
    if doc_kind='challan' then
      select * into parent from public.sales_documents where company_id=tenant and kind<>'challan'
        and (case when d ? 'source_id' then id=d->>'source_id' else number=d->>'order_ref' end);
      if (parent.id is null and d ? 'source_id') or parent.archived or parent.document->>'status' in ('cancelled','converted')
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

create function public.check_invoice_allocations()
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
          and src||':'||(l->>'id')=a->>'key' and d.kind in ('quotation','challan')
          and coalesce(nullif(d.document->>'customer_id',''),new.customer_id::text)=new.customer_id::text)
        then raise check_violation using message='Invalid invoice source'; end if;
      perform public.check_sales_balance(new.company_id,src);
    end if;
  end loop;
  return new;
end $$;
revoke all on function public.check_invoice_allocations() from public,anon,authenticated;
create trigger check_allocations after insert or update of allocations,status on public.invoices
  for each row execute function public.check_invoice_allocations();
commit;
