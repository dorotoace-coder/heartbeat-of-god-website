-- Only after authenticated cloud invocation, alert test and review have passed.
select cron.alter_job(jobid, active := true) from cron.job where jobname in ('hbg-site-care-hosted','hbg-site-care-watchdog');
