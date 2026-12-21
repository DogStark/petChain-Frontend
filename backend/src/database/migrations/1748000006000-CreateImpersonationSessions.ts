import { MigrationInterface, QueryRunner } from 'typeorm';

/** Admin impersonation sessions and audit attribution (#1645). */
export class CreateImpersonationSessions1748000006000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "impersonation_sessions" (
        "id"             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "admin_id"       UUID NOT NULL,
        "target_user_id" UUID NOT NULL,
        "reason"         VARCHAR(500) NULL,
        "started_at"     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "expires_at"     TIMESTAMPTZ NOT NULL,
        "ended_at"       TIMESTAMPTZ NULL,
        "ended_by"       UUID NULL
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_impersonation_sessions_admin" ON "impersonation_sessions" ("admin_id")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_impersonation_sessions_target" ON "impersonation_sessions" ("target_user_id")`);
    await queryRunner.query(`ALTER TABLE "audit_logs" ADD COLUMN IF NOT EXISTS "impersonatedUserId" UUID NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "audit_logs" DROP COLUMN IF EXISTS "impersonatedUserId"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "impersonation_sessions"`);
  }
}
