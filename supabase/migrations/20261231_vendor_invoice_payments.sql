begin;

alter table public.purchase_invoices add column paid_amount numeric not null default 0;
alter table public.payments
  add column purchase_invoice_id uuid references public.purchase_invoices(id),
  add constraint vendor_bill_allocation check (purchase_invoice_id is null or (
    type = 'outward' and party_type = 'supplier' and supplier_id is not null
    and customer_id is null and company_id is not null and status in ('posted','cancelled')
    and amount > 0 and amount = round(amount,2) and amount < 'Infinity'::numeric
    and allocated_amount = amount and unallocated_amount = 0
  ));
create index payments_purchase_invoice on public.payments(purchase_invoice_id)
  where purchase_invoice_id is not null;

create function public.guard_purchase_balance() returns trigger
language plpgsql set search_path = '' as $$
begin
  if pg_trigger_depth() = 1 and
    (case when tg_op = 'INSERT' then new.paid_amount <> 0
          else new.paid_amount <> old.paid_amount end) then
    raise check_violation using message = 'Record or cancel a payment to change the paid amount.';
  end if;
  if new.paid_amount < 0 or (new.paid_amount > 0 and (
    new.status <> 'posted' or new.total_amount < new.paid_amount
    or new.company_id is distinct from old.company_id
    or new.supplier_id is distinct from old.supplier_id
  )) then
    raise check_violation using message = 'Cancel linked payments before changing this purchase bill.';
  end if;
  return new;
end $$;
create trigger guard_purchase_balance before insert or update on public.purchase_invoices
for each row execute function public.guard_purchase_balance();

-- The conditional UPDATE locks the bill and rechecks the balance after concurrent payments.
-- Run under the caller's existing company and manager policies.
create function public.apply_vendor_payment() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op <> 'INSERT' and old.purchase_invoice_id is not null and old.status = 'posted' then
    update public.purchase_invoices set paid_amount = paid_amount - old.amount
      where id = old.purchase_invoice_id and company_id = old.company_id and supplier_id = old.supplier_id;
    if not found then raise check_violation using message = 'Cannot reverse this invoice payment.'; end if;
  end if;
  if tg_op <> 'DELETE' and new.purchase_invoice_id is not null then
    if new.status = 'posted' then
      update public.purchase_invoices set paid_amount = paid_amount + new.amount
        where id = new.purchase_invoice_id and company_id = new.company_id and supplier_id = new.supplier_id
          and status = 'posted' and paid_amount + new.amount <= total_amount;
      if not found then
        raise check_violation using message = 'Invoice unavailable or payment exceeds the remaining balance. Refresh and retry.';
      end if;
    elsif not exists (select from public.purchase_invoices where id = new.purchase_invoice_id
      and company_id = new.company_id and supplier_id = new.supplier_id) then
      raise check_violation using message = 'Invalid vendor invoice.';
    end if;
  end if;
  return null;
end $$;
create trigger apply_vendor_payment after insert or update or delete on public.payments
for each row execute function public.apply_vendor_payment();

commit;
