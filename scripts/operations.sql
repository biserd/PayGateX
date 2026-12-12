-- Run only with operator D1 access. Output is internal.
SELECT 'Base Sepolia · test USDC' AS environment, id,workspace,service,status,quotes,verified,settled,
  delivered,failed,investigate,mismatches,test_atomic,round(1.0*test_atomic/nullif(settled,0),2) AS avg_atomic,
  round(100.0*delivered/nullif(settled,0),2) AS delivery_percent, outcome, checked_at
FROM paygate_operations_report ORDER BY investigate DESC, mismatches DESC,settled DESC;

SELECT 'Base Sepolia' AS network,workspace,sum(test_atomic) AS seller_gross_test_atomic,
  sum(delivered) AS deliveries,0 AS commercial_platform_revenue,
  'unclassified' AS buyer_relationship
FROM paygate_operations_report GROUP BY workspace;

SELECT day,source,landing_path,event,sum(total) AS events FROM paygate_funnel_daily
WHERE day>=date('now','-29 days') GROUP BY day,source,landing_path,event ORDER BY day DESC;
SELECT source, count(*) AS workspaces, count(first_tested_at) AS tested,
  count(first_published_at) AS published,
  sum(CASE WHEN first_published_at-first_signed_in_at BETWEEN 0 AND 300 THEN 1 ELSE 0 END) AS published_in_five_minutes
FROM paygate_activation WHERE first_signed_in_at>=unixepoch()-2592000 GROUP BY source;
SELECT kind,count(*) AS events FROM paygate_events WHERE occurred_at>unixepoch()-86400 GROUP BY kind;
SELECT p.id, p.operation_id, p.state, p.created_at,
  p.requirement->>'network' AS network,p.requirement->>'amount' AS amount_atomic,
  p.settlement->>'transaction' AS tx FROM paygate_purchases p
WHERE state IN ('payment_unknown','upstream_unknown','retryable') OR
 (state IN ('settling','fulfilling','paid') AND unixepoch(updated_at)<unixepoch()-90)
ORDER BY p.created_at LIMIT 50;
SELECT status,count(*) AS deliveries FROM paygate_outbox GROUP BY status;
