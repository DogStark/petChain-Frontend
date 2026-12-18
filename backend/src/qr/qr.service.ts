import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface GdprDeletionOptions {
  /** What to do with pet records linked to the user. */
  petHandling: 'transfer' | 'orphan';
  /** Optional user id that receives transferred pets. */
  transferToUserId?: string;
}

export interface GdprDeletionReport {
  userId: string;
  deleted: string[];
  retained: string[];
  reasons: Record<string, string>;
  revokedQrCodes: number;
  petsTransferred: number;
  petsOrphaned: number;
  anonymizedTxHashes: string[];
  completedAt: string;
}

@Injectable()
export class QrService {
  private readonly logger = new Logger(QrService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * GDPR data deletion hardened for Stellar on-chain references.
   *
   * On-chain data cannot be deleted, so we sever all off-chain links and
   * identifiers, retain only anonymized transaction hashes in an audit log,
   * and return a report describing what was deleted, what was retained, and why.
   */
  async handleGdprDeletion(
    userId: string,
    options: GdprDeletionOptions,
  ): Promise<GdprDeletionReport> {
    const deleted: string[] = [];
    const retained: string[] = [];
    const reasons: Record<string, string> = {};

    // 1. Revoke all QR codes linked to the user.
    const qrCodes = await this.prisma.qrCode.findMany({
      where: { userId },
      select: { id: true, stellarTxHash: true },
    });

    const revokedQrCodes = await this.prisma.qrCode.updateMany({
      where: { userId },
      data: { revoked: true, revokedAt: new Date(), userId: null },
    });
    deleted.push(`qr_codes:${revokedQrCodes.count}`);

    // 2. Handle pet records per the user's choice.
    let petsTransferred = 0;
    let petsOrphaned = 0;
    if (options.petHandling === 'transfer' && options.transferToUserId) {
      const result = await this.prisma.pet.updateMany({
        where: { ownerId: userId },
        data: { ownerId: options.transferToUserId },
      });
      petsTransferred = result.count;
      deleted.push(`pets_transferred:${petsTransferred}`);
    } else {
      const result = await this.prisma.pet.updateMany({
        where: { ownerId: userId },
        data: { ownerId: null },
      });
      petsOrphaned = result.count;
      deleted.push(`pets_orphaned:${petsOrphaned}`);
    }

    // 3. Retain blockchain transaction hashes in an anonymized audit log,
    //    stripping all personal data.
    const txHashes = qrCodes
      .map((qr) => qr.stellarTxHash)
      .filter((hash): hash is string => Boolean(hash));

    if (txHashes.length > 0) {
      await this.prisma.anonymizedAuditLog.createMany({
        data: txHashes.map((txHash) => ({
          txHash,
          eventType: 'GDPR_DELETION',
          createdAt: new Date(),
        })),
        skipDuplicates: true,
      });
      retained.push(`stellar_tx_hashes:${txHashes.length}`);
      reasons['stellar_tx_hashes'] =
        'On-chain Stellar transaction hashes cannot be deleted; retained in anonymized audit log with personal data stripped.';
    }

    // 4. Strip remaining personal data from the user record.
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        email: null,
        name: null,
        deletedAt: new Date(),
      },
    });
    deleted.push('user_personal_data');

    const report: GdprDeletionReport = {
      userId,
      deleted,
      retained,
      reasons,
      revokedQrCodes: revokedQrCodes.count,
      petsTransferred,
      petsOrphaned,
      anonymizedTxHashes: txHashes,
      completedAt: new Date().toISOString(),
    };

    this.logger.log(
      `GDPR deletion completed for user ${userId}: ${deleted.join(', ')}`,
    );

    return report;
  }
}
