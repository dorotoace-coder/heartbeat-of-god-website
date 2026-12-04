select cron.alter_job(jobid, active := false) from cron.job where jobname in ('hbg-site-care-hosted','hbg-site-care-watchdog');
