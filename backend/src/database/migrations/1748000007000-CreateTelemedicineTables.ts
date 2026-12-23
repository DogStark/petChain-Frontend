import { MigrationInterface, QueryRunner } from 'typeorm';

/** Telemedicine availability and video consultations (#1646). */
export class CreateTelemedicineTables1748000007000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "vets" ADD COLUMN IF NOT EXISTS "offersTelemedicine" BOOLEAN NOT NULL DEFAULT FALSE`);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "telemedicine_availability" (
        "id"           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "vet_id"       UUID NOT NULL REFERENCES "vets"("id") ON DELETE CASCADE,
        "day_of_week"  SMALLINT NOT NULL CHECK ("day_of_week" BETWEEN 0 AND 6),
        "start_time"   VARCHAR(5) NOT NULL,
        "end_time"     VARCHAR(5) NOT NULL,
        "slot_minutes" SMALLINT NOT NULL DEFAULT 30,
        "created_at"   TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_telemedicine_availability_vet_day" ON "telemedicine_availability" ("vet_id", "day_of_week")`,
    );
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "video_consultations_status_enum" AS ENUM ('scheduled', 'completed', 'cancelled');
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "video_consultations" (
        "id"                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "pet_id"            UUID NOT NULL REFERENCES "pets"("id") ON DELETE CASCADE,
        "owner_id"          UUID NOT NULL,
        "vet_id"            UUID NOT NULL REFERENCES "vets"("id"),
        "scheduled_at"      TIMESTAMPTZ NOT NULL,
        "duration_minutes"  SMALLINT NOT NULL DEFAULT 30,
        "status"            "video_consultations_status_enum" NOT NULL DEFAULT 'scheduled',
        "reason"            VARCHAR(500) NULL,
        "video_url"         VARCHAR(300) NOT NULL,
        "link_sent_at"      TIMESTAMPTZ NULL,
        "notes"             TEXT NULL,
        "medical_record_id" UUID NULL,
        "created_at"        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updated_at"        TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_video_consultations_owner" ON "video_consultations" ("owner_id")`);
    // One scheduled video consultation per vet per start time.
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_video_consultations_vet_slot"
        ON "video_consultations" ("vet_id", "scheduled_at") WHERE "status" = 'scheduled'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "video_consultations"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "video_consultations_status_enum"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "telemedicine_availability"`);
    await queryRunner.query(`ALTER TABLE "vets" DROP COLUMN IF EXISTS "offersTelemedicine"`);
  }
}
