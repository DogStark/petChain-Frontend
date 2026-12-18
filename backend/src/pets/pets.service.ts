import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface GdprDeletionOptions {
  /** What to do with pets linked to the user: transfer to another owner or orphan them. */
  petDisposition: 'transfer' | 'orphan';
  /** Optional new owner id when petDisposition is 'transfer'. */
  transferToUserId?: string;
}

export interface GdprDeletionConfirmation {
  userId: string;
  deleted: string[];
  retained: { item: string; reason: string }[];
  revokedQrCodes: number;
  petsHandled: { petId: string; action: 'transferred' | 'orphaned' }[];
  anonymizedAuditLogIds: string[];
  completedAt: string;
}

@Injectable()
export class PetsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * GDPR data deletion hardened for Stellar on-chain references.
   *
   * On-chain data cannot be deleted, so we sever all off-chain links and
   * identifiers, retain only anonymized blockchain transaction hashes in an
   * audit log, and return a confirmation describing what was/wasn't deleted.
   */
  async deleteUserDataGdpr(
    userId: string,
    options: GdprDeletionOptions,
  ): Promise<GdprDeletionConfirmation> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { pets: true },
    });
    if (!user) {
      throw new NotFoundException(`User ${userId} not found`);
    }

    const deleted: string[] = [];
    const retained: { item: string; reason: string }[] = [];
    const petsHandled: { petId: string; action: 'transferred' | 'orphaned' }[] = [];
    const anonymizedAuditLogIds: string[] = [];

    // 1. Revoke all QR codes linked to the user.
    const qrCodes = await this.prisma.qrCode.findMany({
      where: { userId },
      select: { id: true },
    });
    if (qrCodes.length > 0) {
      await this.prisma.qrCode.updateMany({
        where: { userId },
        data: { revoked: true, revokedAt: new Date() },
      });
      deleted.push(`Revoked ${qrCodes.length} QR code(s)`);
    }

    // 2. Transfer or orphan pet records per the user's choice.
    for (const pet of user.pets) {
      if (options.petDisposition === 'transfer' && options.transferToUserId) {
        await this.prisma.pet.update({
          where: { id: pet.id },
          data: { ownerId: options.transferToUserId },
        });
        petsHandled.push({ petId: pet.id, action: 'transferred' });
      } else {
        await this.prisma.pet.update({
          where: { id: pet.id },
          data: { ownerId: null, orphaned: true },
        });
        petsHandled.push({ petId: pet.id, action: 'orphaned' });
      }
    }
    if (petsHandled.length > 0) {
      deleted.push(
        `Handled ${petsHandled.length} pet record(s) via ${options.petDisposition}`,
      );
    }

    // 3. Retain blockchain transaction hashes in an anonymized audit log,
    //    stripping all personal data.
    const transactions = await this.prisma.blockchainTransaction.findMany({
      where: { userId },
      select: { id: true, txHash: true },
    });
    for (const tx of transactions) {
      const auditLog = await this.prisma.anonymizedAuditLog.create({
        data: {
          txHash: tx.txHash,
          reason: 'GDPR deletion - on-chain reference retained',
          userId: null,
        },
      });
      anonymizedAuditLogIds.push(auditLog.id);
    }
    if (transactions.length > 0) {
      retained.push({
        item: `${transactions.length} Stellar transaction hash(es)`,
        reason:
          'On-chain data cannot be deleted; hashes retained in anonymized audit log with personal data stripped',
      });
    }

    // 4. Delete the user's personal database records.
    await this.prisma.user.delete({ where: { id: userId } });
    deleted.push('User personal data');

    return {
      userId,
      deleted,
      retained,
      revokedQrCodes: qrCodes.length,
      petsHandled,
      anonymizedAuditLogIds,
      completedAt: new Date().toISOString(),
    };
  }
}
