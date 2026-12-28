-- Run in a disposable database with an active fixture profile and auth.uid() set.
begin;
do $$
declare
  tenant uuid := (select company_id from profiles where id=auth.uid());
  quote jsonb := '{"id":"test-q","quote_number":"QT-TEST","status":"accepted","lines":[{"id":"a","item_id":"f","qty":10}]}';
  dc jsonb := '{"id":"test-d","source_id":"test-q","challan_number":"DC-TEST","status":"dispatched","lines":[{"id":"b","item_id":"f","source_line_id":"a","dispatch_qty":6}]}';
begin
  perform save_sales_documents(tenant,jsonb_build_array(quote,dc));
  begin
    perform save_sales_documents(tenant,jsonb_build_array(dc || '{"id":"test-d2","challan_number":"DC-TEST-2"}'));
    raise exception 'Over-dispatch succeeded';
  exception when check_violation then null; end;
  begin
    perform save_sales_documents(tenant,jsonb_build_array(quote || '{"_revision":99}'));
    raise exception 'Stale edit succeeded';
  exception when serialization_failure then null; end;
  begin
    perform save_sales_documents(gen_random_uuid(),jsonb_build_array(quote));
    raise exception 'Cross-company write succeeded';
  exception when insufficient_privilege then null; end;
  begin
    insert into invoices(company_id,invoice_number,type,date,allocations)
      values(tenant,'TEST-OVERBILL','gst',current_date,'[{"key":"test-q:a","qty":5}]');
    raise exception 'Direct invoice exceeded undelivered quantity';
  exception when check_violation then null; end;
  begin
    perform save_sales_documents(tenant,jsonb_build_array(quote || '{"_revision":1,"_archive":true}'));
    raise exception 'Linked quote archived';
  exception when check_violation then null; end;
  begin
    perform save_sales_documents(tenant,jsonb_build_array(quote || '{"id":"another","quote_number":"OTHER"}',
      quote || '{"id":"collision"}'));
    raise exception 'Duplicate number accepted';
  exception when unique_violation then null; end;
  if exists(select from sales_documents where company_id=tenant and id='another')
    then raise exception 'Partial import survived a collision'; end if;
  perform save_sales_documents(tenant,jsonb_build_array(dc || '{"_revision":1,"status":"delivered"}'));
  if (select revision from sales_documents where id='test-d' and company_id=tenant) is distinct from 2
    then raise exception 'Wrong revision'; end if;
end $$;
rollback;
