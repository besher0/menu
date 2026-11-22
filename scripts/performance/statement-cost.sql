-- Optional. Use only where pg_stat_statements is installed, preloaded and readable.
-- Two samples with the same stats reset time give interval deltas. No SQL text.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '2s';
SELECT queryid, calls, total_exec_time, rows
FROM pg_stat_statements
WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
  AND queryid IS NOT NULL
ORDER BY total_exec_time DESC LIMIT 20;
COMMIT;
