create or replace function eschool.dispatch_dvl_reporting_events()
returns void language plpgsql security definer set search_path = ''
as $$
declare v_url text; v_token text; v_gateway_key text; v_event record; v_response record; v_request_id bigint; v_attempts integer; v_delay integer;
begin
 select decrypted_secret into v_url from vault.decrypted_secrets where name='dvl_management_hub_events_url' limit 1;
 select decrypted_secret into v_token from vault.decrypted_secrets where name='dvl_ingest_token_e_school' limit 1;
 select decrypted_secret into v_gateway_key from vault.decrypted_secrets where name='dvl_management_hub_publishable_key' limit 1;
 if coalesce(v_url,'')='' or coalesce(v_token,'')='' or coalesce(v_gateway_key,'')='' then return; end if;
 for v_response in select o.id,o.attempts,r.status_code,r.error_msg,r.timed_out from eschool.dvl_reporting_outbox o left join net._http_response r on r.id=o.http_request_id where o.delivery_status='sending' and (r.id is not null or o.dispatched_at<now()-interval '10 minutes') for update of o skip locked loop
  if v_response.status_code between 200 and 299 then
   update eschool.dvl_reporting_outbox set delivery_status='delivered',delivered_at=now(),last_error=null where id=v_response.id;
  else
   v_attempts:=greatest(v_response.attempts,1); v_delay:=least(60,power(2,least(v_attempts,6))::integer);
   update eschool.dvl_reporting_outbox set delivery_status='failed',last_error=left(coalesce(v_response.error_msg,case when v_response.timed_out then 'Management Hub request timed out' when v_response.status_code is not null then 'Management Hub returned HTTP '||v_response.status_code::text else 'No HTTP response received within 10 minutes' end),500),next_attempt_at=now()+make_interval(mins=>v_delay) where id=v_response.id;
  end if;
 end loop;
 for v_event in select id,event_id,event_type,schema_version,occurred_at,payload,attempts from eschool.dvl_reporting_outbox where delivery_status in ('pending','failed') and next_attempt_at<=now() order by created_at for update skip locked limit 20 loop
  begin
   v_request_id:=net.http_post(url:=v_url,body:=jsonb_build_object('sourceKey','e-school','eventId',v_event.event_id,'eventType',v_event.event_type,'schemaVersion',v_event.schema_version,'occurredAt',v_event.occurred_at,'payload',v_event.payload),headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||v_gateway_key,'apikey',v_gateway_key,'x-dvl-source-token',v_token),timeout_milliseconds:=10000);
   update eschool.dvl_reporting_outbox set delivery_status='sending',http_request_id=v_request_id,dispatched_at=now(),attempts=attempts+1,last_error=null where id=v_event.id;
  exception when others then
   v_attempts:=v_event.attempts+1; v_delay:=least(60,power(2,least(v_attempts,6))::integer);
   update eschool.dvl_reporting_outbox set delivery_status='failed',attempts=v_attempts,last_error=left(sqlerrm,500),next_attempt_at=now()+make_interval(mins=>v_delay) where id=v_event.id;
  end;
 end loop;
end; $$;