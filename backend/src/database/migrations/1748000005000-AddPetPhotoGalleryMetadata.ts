import { MigrationInterface, QueryRunner } from 'typeorm';

/** Gallery metadata for pet photos: date, caption and health category (#1644). */
export class AddPetPhotoGalleryMetadata1748000005000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "pet_photos_healthcategory_enum" AS ENUM ('wound', 'skin', 'weight', 'general');
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);
    await queryRunner.query(`ALTER TABLE "pet_photos" ADD COLUMN IF NOT EXISTS "takenAt" DATE NULL`);
    await queryRunner.query(`ALTER TABLE "pet_photos" ADD COLUMN IF NOT EXISTS "caption" VARCHAR(280) NULL`);
    await queryRunner.query(
      `ALTER TABLE "pet_photos" ADD COLUMN IF NOT EXISTS "healthCategory" "pet_photos_healthcategory_enum" NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "pet_photos" DROP COLUMN IF EXISTS "healthCategory"`);
    await queryRunner.query(`ALTER TABLE "pet_photos" DROP COLUMN IF EXISTS "caption"`);
    await queryRunner.query(`ALTER TABLE "pet_photos" DROP COLUMN IF EXISTS "takenAt"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "pet_photos_healthcategory_enum"`);
  }
}
