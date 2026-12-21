import { MigrationInterface, QueryRunner } from 'typeorm';

/** Approximate city/country per device session for the device management page (#1651). */
export class AddSessionLocation1748000009000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "city" VARCHAR(120) NULL`);
    await queryRunner.query(`ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "country" VARCHAR(120) NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "sessions" DROP COLUMN IF EXISTS "country"`);
    await queryRunner.query(`ALTER TABLE "sessions" DROP COLUMN IF EXISTS "city"`);
  }
}
