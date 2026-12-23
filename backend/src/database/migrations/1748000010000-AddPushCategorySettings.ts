import { MigrationInterface, QueryRunner } from 'typeorm';

/** Per-category browser push toggles (#1654). */
export class AddPushCategorySettings1748000010000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const column of ['pushAppointmentReminders', 'pushSecurityAlerts', 'pushLostPetAlerts']) {
      await queryRunner.query(
        `ALTER TABLE "notification_settings" ADD COLUMN IF NOT EXISTS "${column}" BOOLEAN NOT NULL DEFAULT TRUE`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const column of ['pushLostPetAlerts', 'pushSecurityAlerts', 'pushAppointmentReminders']) {
      await queryRunner.query(`ALTER TABLE "notification_settings" DROP COLUMN IF EXISTS "${column}"`);
    }
  }
}
