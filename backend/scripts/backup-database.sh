#!/bin/bash

# PetChain Database Backup Script
# This script creates automated backups of the PostgreSQL database

set -euo pipefail

# Configuration
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
DB_NAME="${DB_NAME:-petchain_db}"
DB_USER="${DB_USER:-postgres}"
BACKUP_DIR="${BACKUP_DIR:-/backups/database}"
S3_BUCKET="${S3_BUCKET:-}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
VERIFY_RESTORE="${VERIFY_RESTORE:-false}"
RESTORE_DB_NAME="${RESTORE_DB_NAME:-${DB_NAME}_restore_verify}"
SLACK_WEBHOOK_URL="${SLACK_WEBHOOK_URL:-}"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="${DB_NAME}_backup_${TIMESTAMP}.sql"
COMPRESSED_FILE="${BACKUP_FILE}.gz"

# Create backup directory if it doesn't exist
mkdir -p "$BACKUP_DIR"

# Logging function
log() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1"
}

# Send failure alert to Slack if configured
notify_failure() {
    local message="$1"
    log "ERROR: $message"
    if [[ -n "$SLACK_WEBHOOK_URL" ]]; then
        local payload
        payload=$(printf '{"text":"Database backup verification failed: %s"}' "$message")
        curl -sS -X POST -H 'Content-Type: application/json' \
            --data "$payload" "$SLACK_WEBHOOK_URL" || log "WARNING: Failed to send Slack alert"
    fi
}

# Error handling
trap 'notify_failure "Backup failed at line $LINENO"' ERR

log "Starting database backup for $DB_NAME"

# Create database backup
log "Creating database dump..."
PGPASSWORD="$DB_PASSWORD" pg_dump \
    -h "$DB_HOST" \
    -p "$DB_PORT" \
    -U "$DB_USER" \
    -d "$DB_NAME" \
    --verbose \
    --clean \
    --if-exists \
    --format=custom \
    --compress=9 \
    --file="$BACKUP_DIR/$BACKUP_FILE"

# Compress backup
log "Compressing backup file..."
gzip "$BACKUP_DIR/$BACKUP_FILE"

# Verify backup integrity
log "Verifying backup integrity..."
if [[ ! -s "$BACKUP_DIR/$COMPRESSED_FILE" ]]; then
    notify_failure "Backup file is empty or missing: $COMPRESSED_FILE"
    exit 1
fi
if ! gzip -t "$BACKUP_DIR/$COMPRESSED_FILE"; then
    notify_failure "Backup verification failed: $COMPRESSED_FILE"
    exit 1
fi

# Calculate backup size
BACKUP_SIZE=$(du -h "$BACKUP_DIR/$COMPRESSED_FILE" | cut -f1)
log "Backup created successfully: $COMPRESSED_FILE (Size: $BACKUP_SIZE)"

# Optional restore verification (used by CI)
if [[ "$VERIFY_RESTORE" == "true" ]]; then
    log "Verifying backup by restoring to $RESTORE_DB_NAME..."
    PGPASSWORD="$DB_PASSWORD" dropdb \
        -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" \
        --if-exists "$RESTORE_DB_NAME"
    PGPASSWORD="$DB_PASSWORD" createdb \
        -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" \
        "$RESTORE_DB_NAME"
    if ! PGPASSWORD="$DB_PASSWORD" pg_restore \
        -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" \
        -d "$RESTORE_DB_NAME" \
        --no-owner \
        "$BACKUP_DIR/$COMPRESSED_FILE"; then
        notify_failure "Restore verification failed for $COMPRESSED_FILE"
        exit 1
    fi
    # Spot-check restored data integrity
    RESTORED_TABLES=$(PGPASSWORD="$DB_PASSWORD" psql \
        -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" \
        -d "$RESTORE_DB_NAME" -tAc \
        "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';")
    if [[ -z "$RESTORED_TABLES" || "$RESTORED_TABLES" -lt 1 ]]; then
        notify_failure "Restore spot-check failed: no tables found in $RESTORE_DB_NAME"
        exit 1
    fi
    log "Restore verification succeeded: $RESTORED_TABLES tables restored"
    PGPASSWORD="$DB_PASSWORD" dropdb \
        -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" \
        --if-exists "$RESTORE_DB_NAME"
fi

# Upload to S3 if configured
if [[ -n "$S3_BUCKET" ]]; then
    log "Uploading backup to S3..."
    aws s3 cp "$BACKUP_DIR/$COMPRESSED_FILE" "s3://$S3_BUCKET/database-backups/$COMPRESSED_FILE" \
        --storage-class STANDARD_IA \
        --server-side-encryption AES256
    
    # Enable S3 versioning and lifecycle rules
    log "Setting S3 object metadata..."
    aws s3api put-object-tagging \
        --bucket "$S3_BUCKET" \
        --key "database-backups/$COMPRESSED_FILE" \
        --tagging 'TagSet=[{Key=BackupType,Value=Database},{Key=Created,Value='$TIMESTAMP'},{Key=Environment,Value=production}]'
fi

# Clean up old local backups
log "Cleaning up local backups older than $RETENTION_DAYS days..."
find "$BACKUP_DIR" -name "*.gz" -type f -mtime +$RETENTION_DAYS -delete

# Clean up old S3 backups if configured
if [[ -n "$S3_BUCKET" ]]; then
    log "Cleaning up S3 backups older than $RETENTION_DAYS days..."
    aws s3 ls "s3://$S3_BUCKET/database-backups/" | \
    while read -r line; do
        createDate=$(echo "$line" | awk '{print $1" "$2}')
        createDate=$(date -d "$createDate" +%s)
        olderThan=$(date -d "$RETENTION_DAYS days ago" +%s)
        if [[ $createDate -lt $olderThan ]]; then
            fileName=$(echo "$line" | awk '{print $4}')
            if [[ $fileName != "" ]]; then
                aws s3 rm "s3://$S3_BUCKET/database-backups/$fileName"
                log "Deleted old S3 backup: $fileName"
            fi
        fi
    done
fi

# Create backup metadata
METADATA_FILE="$BACKUP_DIR/backup_metadata_${TIMESTAMP}.json"
cat > "$METADATA_FILE" << EOF
{
    "backup_type": "database",
    "database_name": "$DB_NAME",
    "backup_file": "$COMPRESSED_FILE",
    "backup_size": "$BACKUP_SIZE",
    "timestamp": "$TIMESTAMP",
    "retention_days": "$RETENTION_DAYS",
    "s3_bucket": "$S3_BUCKET",
    "success": true
}
EOF

log "Database backup completed successfully"
log "Metadata saved to: $METADATA_FILE"

exit 0
