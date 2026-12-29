-- Empty, isolated test database with migrations installed. No email sent.
begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('10000000-0000-0000-0000-000000000001','manager@example.test',now()),
 ('10000000-0000-0000-0000-000000000002','staff@example.test',now());
insert into companies(id,name,gstin,address,city,state,state_code,pincode,phone,email)
values('20000000-0000-0000-0000-000000000001','Test','X','a','c','s','sc','p','ph','e'),
('20000000-0000-0000-0000-000000000002','Other','Y','a','c','s','sc','p','ph','e');
insert into profiles(id,email,full_name,company_id,role)
values('10000000-0000-0000-0000-000000000001','manager@example.test','Manager','20000000-0000-0000-0000-000000000001','manager');
insert into items(id,company_id,name,sku,type) values
('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','Tile','A','finished_good'),
('30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002','Other','B','finished_good');
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000001';
insert into staff_invitations(email,full_name,company_id) values('staff@example.test','Staff',erp_company());
insert into invoices(id,company_id,invoice_number,type,date,status,total_amount)
values ('40000000-0000-0000-0000-000000000001',erp_company(),'TEST','gst',current_date,'posted',118);
insert into invoice_lines(id,invoice_id,item_id,qty,rate,taxable_amount,gst_rate,cgst_amount,sgst_amount,line_total)
values('50000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001',10,10,100,18,9,9,118);
do $$
declare l uuid:='50000000-0000-0000-0000-000000000001'; req uuid:=gen_random_uuid();
begin
 assert (select count(*) from items)=1;
 assert (select count(*) from companies)=1;
 perform post_sales_return(req,l,4,'Breakage');
 perform post_sales_return(req,l,4,'Breakage');
 begin
   perform post_sales_return(gen_random_uuid(),l,7,'Excess');
   raise exception 'excess accepted';
 exception when others then if sqlerrm not like 'Return exceeds%' then raise; end if; end;
 assert (select qty_on_hand from stock_balances)=4;
 assert (select credited_amount from invoices)=47.2;
 assert (select count(*) from stock_movements)=1;
 begin
   update invoices set status='cancelled';
   raise exception 'cancelled credited invoice';
 exception when others then if sqlerrm not like 'Invoices with credit%' then raise; end if; end;
end $$;
set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000002';
do $$ begin
 assert claim_staff_invitation();
 assert not erp_manager();
 assert (select count(*) from profiles)=1;
 begin update profiles set role='manager'; raise exception 'role escalation'; exception when insufficient_privilege then null; end;
 begin insert into invoices(invoice_number,type,company_id,date,status) values('bad','gst',erp_company(),current_date,'posted');
 raise exception 'posted by accountant'; exception when insufficient_privilege then null; end;
 update invoices set status='approved';
 assert not found;
 begin perform post_sales_return(gen_random_uuid(),(select id from invoice_lines),1,'test');
 raise exception 'unauthorized return'; exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000001';
select set_staff_active('10000000-0000-0000-0000-000000000002',false);
set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000002';
do $$ begin
 assert erp_company() is null;
 assert not exists(select from invoices);
 assert not exists(select from invoice_lines);
 assert not exists(select from stock_balances);
 assert not exists(select from sales_returns);
end $$;
rollback;
