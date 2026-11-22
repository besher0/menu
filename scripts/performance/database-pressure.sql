-- Run manually with psql on the intended database, using a read-only role.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '2s';
SELECT count(*) AS client_connections,
       count(*) FILTER (WHERE state = 'active') AS active,
       count(*) FILTER (WHERE wait_event_type = 'Lock') AS waiting_lock,
       count(*) FILTER (WHERE state IS NULL) AS hidden_state,
       current_setting('max_connections')::int AS cluster_max_connections
FROM pg_stat_activity
WHERE datname = current_database() AND backend_type = 'client backend' AND pid <> pg_backend_pid();

SELECT deadlocks, xact_rollback, stats_reset FROM pg_stat_database WHERE datname = current_database();
SELECT EXISTS (SELECT FROM pg_extension WHERE extname = 'pg_stat_statements') AS statements_installed;
COMMIT;
