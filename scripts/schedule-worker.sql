-- Run as postgres after configuring the mosir_worker secret in Supabase Vault.
SELECT cron.schedule('mosir-worker', '* * * * *', $job$
  SELECT net.http_post(
    url := 'https://mosir-alpha.vercel.app/api/internal/jobs',
    headers := jsonb_build_object('Authorization', 'Bearer ' ||
      (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'mosir_worker')),
    timeout_milliseconds := 55000
  )
$job$);
