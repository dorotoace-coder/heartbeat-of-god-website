reset role;
-- Fake outbound HTTP/Vault/Cron only in a disposable test database.
create schema net;
create schema vault;
create schema cron;
create table net.calls(id bigint generated always as identity,body jsonb);
create table net._http_response(id bigint,status_code integer,content text);
create table vault.decrypted_secrets(name text,decrypted_secret text);
insert into vault.decrypted_secrets values('site_care_telegram_token','123:fictional_token'),('site_care_telegram_chat','123');
create table cron.job(jobid bigint generated always as identity primary key,jobname text unique,active boolean default true);
create function cron.schedule(p_name text,p_schedule text,p_command text) returns bigint language sql as $$insert into cron.job(jobname) values(p_name) returning jobid$$;
create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer) returns bigint language sql as $$insert into net.calls(body) values(body) returning id$$;

create function cron.alter_job(p_id bigint,active boolean) returns void language sql as $$update cron.job set active=$2 where jobid=$1$$;
