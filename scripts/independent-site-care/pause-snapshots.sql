select cron.alter_job(jobid,active:=false) from cron.job where jobname='hbg-resource-snapshots';
