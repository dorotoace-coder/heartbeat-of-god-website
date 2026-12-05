-- Explicit production activation approval required.
select cron.alter_job(jobid,active:=true) from cron.job where jobname='hbg-resource-snapshots';
