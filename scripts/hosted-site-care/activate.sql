-- Only after authenticated cloud invocation, alert test and review have passed.
update cron.job set active=true where jobname in ('hbg-site-care-hosted','hbg-site-care-watchdog');
