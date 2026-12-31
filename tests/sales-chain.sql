-- Run on an isolated test database after the ERP migrations.
begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('10000000-0000-0000-0000-000000000001','manager@example.test',now());
insert into companies(id,name,gstin,address,city,state,state_code,pincode,phone,email)
values('20000000-0000-0000-0000-000000000001','Test','X','a','c','s','sc','p','ph','e');
insert into profiles(id,email,full_name,company_id,role)
values('10000000-0000-0000-0000-000000000001','manager@example.test','Manager','20000000-0000-0000-0000-000000000001','manager');
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000001';
do $$
declare
  buyer uuid:=gen_random_uuid(); product uuid:=gen_random_uuid(); bill uuid; doc jsonb;
  q jsonb:='{"id":"q","quote_number":"Q","status":"converted","lines":[{"id":"a","qty":10}]}';
  so jsonb:='{"id":"s","order_number":"SO","quote_ref":"Q","status":"confirmed","lines":[{"id":"a","ordered_qty":10}]}';
  pi jsonb:='{"id":"p","invoice_number":"PI","type":"proforma","order_id":"s","status":"submitted","lines":[{"id":"a","qty":10}]}';
  dc jsonb:='{"id":"d","challan_number":"DC","source_id":"p","status":"dispatched","lines":[{"id":"b","source_line_id":"a","dispatch_qty":10}]}';
  ret jsonb:='{"prebill_return":{"reason":"damage","date":"2026-12-31","quantities":{"b":2}}}';
  h jsonb; entry jsonb; version timestamptz;
begin
  insert into customers(id,company_id,name,address,city,state,phone) values(buyer,erp_company(),'Buyer','a','c','s','p');
  insert into items(id,company_id,name,sku,type) values(product,erp_company(),'Pavers','sku','finished_good');
  foreach doc in array array[q,so,pi,dc] loop
    perform save_sales_documents(erp_company(),jsonb_build_array(
      jsonb_set(doc,'{lines,0,item_id}',to_jsonb(product)) || jsonb_build_object('customer_id',buyer)));
  end loop;
  select document into dc from sales_documents where id='d';
  perform save_sales_documents(erp_company(),jsonb_build_array(dc||ret||'{"_revision":1}'));
  h:=jsonb_build_object('company_id',erp_company(),'customer_id',buyer,'date',current_date,'type','gst',
    'invoice_number','INV','billing_address','Office','shipping_address','Site');
  entry:=jsonb_build_object('item_id',product,'source_key','d:b','available_qty',10,'qty',9,'rate',100,'gst_rate',18);
  begin
    perform convert_sales_document(h,jsonb_build_array(entry),'[{"key":"d:b","used":0}]');
    raise exception 'Billed returned items';
  exception when check_violation then null; end;
  bill:=convert_sales_document(h,jsonb_build_array(entry||'{"qty":8}'),'[{"key":"d:b","used":0}]');
  if not exists(select from invoices where id=bill and total_amount=944 and billing_address='Office' and shipping_address='Site')
    then raise exception 'Invoice totals or addresses missing'; end if;
  for doc in select document||jsonb_build_object('_revision',revision) from sales_documents where company_id=erp_company() loop
    begin
      perform save_sales_documents(erp_company(),jsonb_build_array(doc||'{"_archive":true}'));
      raise exception 'Premature deletion %',doc->>'id';
    exception when check_violation then null; end;
  end loop;
  begin
    perform save_sales_documents(erp_company(),jsonb_build_array(dc||'{"_revision":2}'));
    raise exception 'Removed return before invoice';
  exception when check_violation then null; end;
  update invoices set status='approved' where id=bill returning updated_at into version;
  perform change_sales_invoice_status(bill,'approved','posted',version);
  if (select qty_on_hand from stock_balances where item_id=product) is distinct from -8 then raise exception 'Stock posting'; end if;
  select to_jsonb(i) into h from invoices i where id=bill;
  select to_jsonb(l) into entry from invoice_lines l where invoice_id=bill;
  perform revise_sales_invoice(h,jsonb_build_array(entry||'{"qty":7}'));
  if not exists(select from invoices where id=bill and status='draft' and total_amount=826 and allocations->0->>'qty'='7')
    or (select qty_on_hand from stock_balances where item_id=product) is distinct from 0 then raise exception 'Revision failed'; end if;
  update invoices set status='approved' where id=bill returning updated_at into version;
  perform change_sales_invoice_status(bill,'approved','posted',version);
  perform change_sales_invoice_status(bill,'posted','cancelled',(select updated_at from invoices where id=bill));
  if (select qty_on_hand from stock_balances where item_id=product) is distinct from 0 then raise exception 'Stock reversal'; end if;
  begin
    perform save_sales_documents(erp_company(),jsonb_build_array(dc||ret||'{"_revision":2,"_archive":true}'));
    raise exception 'Deleted challan before return';
  exception when check_violation then null; end;
  perform save_sales_documents(erp_company(),jsonb_build_array(dc||'{"_revision":2}'));
  for doc in select document||jsonb_build_object('_revision',revision) from sales_documents where company_id=erp_company()
      order by array_position(array['d','p','s','q'],id) loop
    perform save_sales_documents(erp_company(),jsonb_build_array(doc||'{"_archive":true}'));
  end loop;
end $$;
rollback;
