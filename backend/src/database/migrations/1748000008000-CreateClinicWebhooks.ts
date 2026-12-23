import { MigrationInterface, QueryRunner } from 'typeorm';

/** Clinic integration webhooks and their delivery log (#1648). */
export class CreateClinicWebhooks1748000008000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "clinic_webhooks" (
        "id"            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "vet_clinic_id" UUID NOT NULL,
        "url"           VARCHAR(2048) NOT NULL,
        "events"        JSONB NOT NULL,
        "secret"        VARCHAR(128) NOT NULL,
        "is_active"     BOOLEAN NOT NULL DEFAULT TRUE,
        "created_at"    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updated_at"    TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_clinic_webhooks_clinic" ON "clinic_webhooks" ("vet_clinic_id")`);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "clinic_webhook_deliveries" (
        "id"              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "webhook_id"      UUID NOT NULL REFERENCES "clinic_webhooks"("id") ON DELETE CASCADE,
        "vet_clinic_id"   UUID NOT NULL,
        "event"           VARCHAR(64) NOT NULL,
        "payload"         JSONB NOT NULL,
        "status"          VARCHAR(16) NOT NULL DEFAULT 'pending',
        "attempts"        SMALLINT NOT NULL DEFAULT 0,
        "response_code"   SMALLINT NULL,
        "error"           VARCHAR(500) NULL,
        "created_at"      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "last_attempt_at" TIMESTAMPTZ NULL,
        "delivered_at"    TIMESTAMPTZ NULL
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_clinic_webhook_deliveries_webhook_created" ON "clinic_webhook_deliveries" ("webhook_id", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_clinic_webhook_deliveries_clinic_created" ON "clinic_webhook_deliveries" ("vet_clinic_id", "created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "clinic_webhook_deliveries"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "clinic_webhooks"`);
  }
}
