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
  vendor uuid:=gen_random_uuid(); other_vendor uuid:=gen_random_uuid();
  bill uuid:=gen_random_uuid(); voucher uuid:=gen_random_uuid();
begin
  insert into suppliers(id,company_id,name,address,city,state,phone)
    values(vendor,erp_company(),'A','a','c','s','p'),(other_vendor,erp_company(),'B','a','c','s','p');
  insert into purchase_invoices(id,company_id,supplier_id,invoice_number,date,total_amount,status)
    values(bill,erp_company(),vendor,'B1',current_date,118.50,'posted');
  insert into payments(id,company_id,supplier_id,payment_number,type,party_type,date,mode,amount,allocated_amount,unallocated_amount,status,purchase_invoice_id)
    values(voucher,erp_company(),vendor,'P1','outward','supplier',current_date,'cash',18.50,18.50,0,'posted',bill);
  assert (select paid_amount from purchase_invoices where id=bill)=18.50;
  begin
    update payments set supplier_id=other_vendor where id=voucher;
    raise exception 'wrong vendor accepted';
  exception when check_violation then null; end;
  begin
    update purchase_invoices set status='cancelled' where id=bill;
    raise exception 'paid bill cancelled';
  exception when check_violation then null; end;
  begin
    insert into payments(company_id,supplier_id,payment_number,type,party_type,date,mode,amount,allocated_amount,unallocated_amount,status,purchase_invoice_id)
      values(erp_company(),vendor,'P2','outward','supplier',current_date,'cash',100.01,100.01,0,'posted',bill);
    raise exception 'overpayment accepted';
  exception when check_violation then null; end;
  insert into payments(company_id,supplier_id,payment_number,type,party_type,date,mode,amount,allocated_amount,unallocated_amount,status,purchase_invoice_id)
    values(erp_company(),vendor,'P2','outward','supplier',current_date,'cash',100,100,0,'posted',bill),
          (erp_company(),vendor,'P3','outward','supplier',current_date,'cash',50,0,50,'posted',null);
  assert (select paid_amount from purchase_invoices where id=bill)=118.50;
  update payments set status='cancelled' where id=voucher;
  assert (select paid_amount from purchase_invoices where id=bill)=100;
  delete from payments where purchase_invoice_id=bill;
  assert (select paid_amount from purchase_invoices where id=bill)=0;
end $$;
rollback;
