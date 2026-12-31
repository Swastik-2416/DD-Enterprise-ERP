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
  vendor uuid:=gen_random_uuid(); product uuid:=gen_random_uuid();
  bill uuid:=gen_random_uuid(); voucher uuid:=gen_random_uuid(); rev uuid; stamp timestamptz;
begin
  insert into suppliers(id,company_id,name,address,city,state,phone) values(vendor,erp_company(),'A','a','c','s','p');
  insert into items(id,company_id,name,sku,type) values(product,erp_company(),'Sand','RM','raw_material');
  insert into purchase_order_returns(company_id,order_id,source_order,quantities,reason,date)
    values(erp_company(),'po',jsonb_build_object('id','po','supplier_id',vendor,'lines','[{"id":"a","qty":10}]'::jsonb),
      '{"a":2}','Damaged',current_date) returning revision into rev;
  begin
    insert into purchase_invoices(company_id,supplier_id,invoice_number,date,purchase_order_id)
      values(erp_company(),vendor,'stale',current_date,'po');
    raise check_violation using message='stale return revision accepted';
  exception when raise_exception then null; end;
  insert into purchase_invoices(id,company_id,supplier_id,invoice_number,date,total_amount,status,purchase_order_id,order_return_revision)
    values(bill,erp_company(),vendor,'B1',current_date,100,'approved','po',rev) returning updated_at into stamp;
  insert into purchase_invoice_lines(invoice_id,item_id,qty,rate,taxable_amount,gst_rate,cgst_amount,sgst_amount,line_total)
    values(bill,product,8,12.50,100,0,0,0,100);
  perform change_purchase_invoice_status(bill,'approved','posted',stamp);
  assert (select qty_on_hand from stock_balances where item_id=product)=8;
  insert into payments(id,company_id,supplier_id,payment_number,type,party_type,date,mode,amount,allocated_amount,unallocated_amount,status,purchase_invoice_id)
    values(voucher,erp_company(),vendor,'P1','outward','supplier',current_date,'cash',10,10,0,'posted',bill);
  select updated_at into stamp from purchase_invoices where id=bill;
  begin
    perform change_purchase_invoice_status(bill,'posted','cancelled',stamp);
    raise check_violation using message='deleted paid invoice';
  exception when raise_exception then null; end;
  begin
    delete from purchase_order_returns where order_id='po';
    raise check_violation using message='deleted return while billed';
  exception when raise_exception then null; end;
  update payments set status='cancelled' where id=voucher;
  perform change_purchase_invoice_status(bill,'posted','cancelled',(select updated_at from purchase_invoices where id=bill));
  assert (select qty_on_hand from stock_balances where item_id=product)=0;
  assert (select count(*) from stock_movements where ref_doc_id=bill)=2;
  delete from purchase_order_returns where order_id='po';
  assert not exists(select from purchase_order_returns where order_id='po');
end $$;
rollback;
