import { MigrationInterface, QueryRunner } from 'typeorm';

/** Sitter / temporary caregiver access links and their view log (#1641). */
export class CreatePetSitterAccessTables1748000004000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "pet_sitter_access_links" (
        "id"                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "pet_id"             UUID NOT NULL REFERENCES "pets"("id") ON DELETE CASCADE,
        "owner_id"           UUID NOT NULL,
        "token_hash"         VARCHAR(64) NOT NULL UNIQUE,
        "sitter_name"        VARCHAR(120) NULL,
        "care_instructions"  TEXT NULL,
        "feeding_schedule"   JSONB NOT NULL DEFAULT '[]',
        "emergency_contacts" JSONB NOT NULL DEFAULT '[]',
        "vet_details"        JSONB NULL,
        "expires_at"         TIMESTAMPTZ NOT NULL,
        "revoked_at"         TIMESTAMPTZ NULL,
        "view_count"         INTEGER NOT NULL DEFAULT 0,
        "last_viewed_at"     TIMESTAMPTZ NULL,
        "created_at"         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updated_at"         TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_pet_sitter_access_links_pet_id" ON "pet_sitter_access_links" ("pet_id")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_pet_sitter_access_links_owner_id" ON "pet_sitter_access_links" ("owner_id")
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "pet_sitter_access_events" (
        "id"             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "access_link_id" UUID NOT NULL REFERENCES "pet_sitter_access_links"("id") ON DELETE CASCADE,
        "pet_id"         UUID NOT NULL,
        "user_agent"     VARCHAR(255) NULL,
        "viewed_at"      TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_pet_sitter_access_events_link_viewed"
        ON "pet_sitter_access_events" ("access_link_id", "viewed_at")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "pet_sitter_access_events"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "pet_sitter_access_links"`);
  }
}
