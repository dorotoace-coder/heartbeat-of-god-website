-- Run only after approved migration. Created PAUSED pending verification.
select cron.schedule('hbg-resource-snapshots','3,18,33,48 * * * *',
  'select site_care_private.capture_resource_snapshot();');
select cron.alter_job(jobid,active:=false) from cron.job where jobname='hbg-resource-snapshots';
