# Disaster Recovery Runbook

This runbook describes how to recover the primary database from its standby
replica in the event of a primary failure.

## Recovery Procedure

1. Confirm the primary database is unreachable.
2. Promote the standby replica to primary (`pg_ctl promote`).
3. Verify the promoted node is no longer in recovery (`pg_is_in_recovery()` returns `f`).
4. Verify data integrity by comparing record counts against the last known good state.
5. Repoint application traffic to the new primary.

## Automated Failover Testing

The failover procedure above is exercised automatically by
`backend/scripts/dr-failover-test.sh`. The script:

- Captures a pre-failover record count from the primary.
- Simulates a primary DB failure.
- Executes the failover (standby promotion) procedure.
- Verifies the standby became the new primary.
- Verifies data integrity via a record-count checksum comparison.
- Logs and reports per-step results with timestamps.

### Running in staging (dry-run)

```bash
DR_DRY_RUN=1 ./backend/scripts/dr-failover-test.sh
```

Dry-run is the default and simulates each step without touching real
infrastructure. To perform a real failover test in staging:

```bash
DR_DRY_RUN=0 \
  DR_PRIMARY_HOST=primary.db.staging.internal \
  DR_STANDBY_HOST=standby.db.staging.internal \
  ./backend/scripts/dr-failover-test.sh
```

Results are written to `DR_LOG_FILE` (default `./dr-failover-test.log`) and
printed to stdout. The script exits non-zero if any step fails.
