import { MigrationInterface, QueryRunner } from 'typeorm';

/** Clinic appointment slot management (#1655). */
export class CreateClinicSlotManagement1748000011000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        ALTER TYPE "appointments_type_enum" ADD VALUE IF NOT EXISTS 'SURGERY_CONSULT';
      EXCEPTION WHEN undefined_object THEN NULL;
      END $$;
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "vet_slot_templates" (
        "id"            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "vet_clinic_id" UUID NOT NULL,
        "vet_id"        UUID NOT NULL,
        "vet_name"      VARCHAR(200) NOT NULL,
        "day_of_week"   SMALLINT NOT NULL CHECK ("day_of_week" BETWEEN 0 AND 6),
        "start_time"    VARCHAR(5) NOT NULL,
        "end_time"      VARCHAR(5) NOT NULL,
        "created_at"    TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_vet_slot_templates_clinic_vet_day" ON "vet_slot_templates" ("vet_clinic_id", "vet_id", "day_of_week")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "slot_blocks" (
        "id"            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "vet_clinic_id" UUID NOT NULL,
        "vet_id"        UUID NULL,
        "starts_at"     TIMESTAMP NOT NULL,
        "ends_at"       TIMESTAMP NOT NULL,
        "reason"        VARCHAR(20) NOT NULL DEFAULT 'other',
        "note"          VARCHAR(300) NULL,
        "created_at"    TIMESTAMP NOT NULL DEFAULT NOW(),
        CHECK ("ends_at" > "starts_at")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_slot_blocks_clinic_starts" ON "slot_blocks" ("vet_clinic_id", "starts_at")`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "appointment_type_durations" (
        "id"               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "vet_clinic_id"    UUID NOT NULL,
        "appointment_type" VARCHAR(30) NOT NULL,
        "duration_minutes" SMALLINT NOT NULL CHECK ("duration_minutes" BETWEEN 5 AND 480),
        "updated_at"       TIMESTAMP NOT NULL DEFAULT NOW(),
        UNIQUE ("vet_clinic_id", "appointment_type")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "appointment_type_durations"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "slot_blocks"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "vet_slot_templates"`);
    // Postgres cannot drop a single enum value; SURGERY_CONSULT is left in place.
  }
}
