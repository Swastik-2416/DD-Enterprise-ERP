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
  cement uuid:=gen_random_uuid(); sand uuid:=gen_random_uuid(); product uuid:=gen_random_uuid();
  batch uuid:=gen_random_uuid(); warehouse uuid:='00000000-0000-0000-0000-000000000001';
  version timestamptz; inputs jsonb; day date:=current_date-1;
begin
  insert into items(id,company_id,name,sku,type,purchase_rate) values
    (cement,erp_company(),'Cement','C','raw_material',120.50),
    (sand,erp_company(),'Sand','S','raw_material',50),
    (product,erp_company(),'Paver','P','finished_good',0);
  insert into stock_balances(item_id,warehouse_id,qty_on_hand) values( cement,warehouse,10),(sand,warehouse,4);
  insert into production_orders(id,company_id,finished_good_id,order_number,planned_date,planned_qty,status)
    values(batch,erp_company(),product,'B1',day-1,110,'approved');
  inputs:=jsonb_build_array(jsonb_build_object('id',cement,'qty',2.25,'rate',120.5),
                           jsonb_build_object('id',sand,'qty',3,'rate',50));
  begin
    perform post_batch(batch,100,jsonb_set(inputs,'{0,rate}','1'),'',warehouse,day);
    raise check_violation using message='Wrong purchase rate accepted';
  exception when raise_exception then null; end;
  begin
    perform post_batch(batch,100,jsonb_set(inputs,'{1,qty}','5'),'',warehouse,day);
    raise check_violation using message='Shortage allowed';
  exception when raise_exception then null; end;
  assert not exists(select from stock_movements where ref_doc_id=batch);
  assert (select qty_on_hand from stock_balances where item_id=cement)=10;
  perform post_batch(batch,100,inputs,'test',warehouse,day);
  begin
    perform post_batch(batch,100,inputs,'test',warehouse,day);
    raise check_violation using message='Duplicate posting allowed';
  exception when raise_exception then null; end;
  update items set purchase_rate=200 where id=cement;
  assert (select qty_on_hand from stock_balances where item_id=cement)=7.75;
  assert (select qty_on_hand from stock_balances where item_id=sand)=1;
  assert (select qty_on_hand from stock_balances where item_id=product)=100;
  assert (select count(*) from stock_movements where ref_doc_id=batch and date=day)=3;
  assert (select sum((m->>'amount')::numeric) from production_orders p,
    jsonb_array_elements(p.material_usage) m where p.id=batch and p.output_date=day and p.actual_qty=100)=421.13;
  select updated_at into version from production_orders where id=batch;
  perform post_batch(batch,95,jsonb_set(inputs,'{0,qty}','3'),'corrected',warehouse,day,'edit',version);
  assert (select qty_on_hand from stock_balances where item_id=cement)=7;
  assert (select qty_on_hand from stock_balances where item_id=sand)=1;
  assert (select qty_on_hand from stock_balances where item_id=product)=95;
  assert (select sum((m->>'amount')::numeric) from production_orders p,
    jsonb_array_elements(p.material_usage) m where p.id=batch and p.notes='corrected')=511.50;
  begin
    perform post_batch(batch,null,null,null,warehouse,day,'cancel',version);
    raise check_violation using message='Stale delete allowed';
  exception when raise_exception then null; end;
  select updated_at into version from production_orders where id=batch;
  update stock_balances set qty_on_hand=90 where item_id=product;
  begin
    perform post_batch(batch,null,null,null,warehouse,day,'cancel',version);
    raise check_violation using message='Cancelled consumed output';
  exception when raise_exception then null; end;
  assert (select qty_on_hand from stock_balances where item_id=cement)=7;
  update stock_balances set qty_on_hand=95 where item_id=product;
  perform post_batch(batch,null,null,null,warehouse,day,'cancel',version);
  assert (select status from production_orders where id=batch)='cancelled';
  assert (select qty_on_hand from stock_balances where item_id=product)=0;
  assert (select qty_on_hand from stock_balances where item_id=cement)=10;
  assert (select qty_on_hand from stock_balances where item_id=sand)=4;
  assert not exists(select item_id from stock_movements where ref_doc_id=batch group by item_id having sum(qty)<>0);
  batch:=gen_random_uuid();
  insert into production_orders(id,company_id,finished_good_id,order_number,planned_date,planned_qty,status)
    values(batch,erp_company(),product,'B2',day,10,'approved') returning updated_at into version;
  perform post_batch(batch,null,null,null,warehouse,null,'cancel',version);
  assert (select status from production_orders where id=batch)='cancelled';
  assert not exists(select from stock_movements where ref_doc_id=batch);
end $$;
rollback;
