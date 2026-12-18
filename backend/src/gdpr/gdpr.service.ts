import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export type PetDisposition = 'transfer' | 'orphan';

export interface GdprDeletionOptions {
  petDisposition?: PetDisposition;
  transferToUserId?: string;
}

export interface GdprDeletionConfirmation {
  userId: string;
  requestedAt: string;
  deleted: string[];
  retained: { item: string; reason: string }[];
  revokedQrCodes: number;
  petDisposition: PetDisposition;
  transferredPets: number;
  orphanedPets: number;
  anonymizedAuditEntries: number;
}

@Injectable()
export class GdprService {
  private readonly logger = new Logger(GdprService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Handles a GDPR data-deletion request, including severing off-chain
   * references to data anchored on the Stellar blockchain.
   */
  async deleteUserData(
    userId: string,
    options: GdprDeletionOptions = {},
  ): Promise<GdprDeletionConfirmation> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { pets: true },
    });
    if (!user) {
      throw new NotFoundException(`User ${userId} not found`);
    }

    const petDisposition: PetDisposition = options.petDisposition ?? 'orphan';
    if (petDisposition === 'transfer' && !options.transferToUserId) {
      throw new Error(
        'transferToUserId is required when petDisposition is "transfer"',
      );
    }

    const deleted: string[] = [];
    const retained: { item: string; reason: string }[] = [];

    // 1. Revoke all QR codes linked to the user.
    const qrResult = await this.prisma.qrCode.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), userId: null },
    });
    deleted.push(`Revoked ${qrResult.count} QR code(s) linked to the user`);

    // 2. Transfer or orphan pet records per the user's choice.
    let transferredPets = 0;
    let orphanedPets = 0;
    if (petDisposition === 'transfer') {
      const transferResult = await this.prisma.pet.updateMany({
        where: { ownerId: userId },
        data: { ownerId: options.transferToUserId },
      });
      transferredPets = transferResult.count;
      deleted.push(
        `Transferred ${transferredPets} pet record(s) to user ${options.transferToUserId}`,
      );
    } else {
      const orphanResult = await this.prisma.pet.updateMany({
        where: { ownerId: userId },
        data: { ownerId: null },
      });
      orphanedPets = orphanResult.count;
      deleted.push(`Orphaned ${orphanedPets} pet record(s)`);
    }

    // 3. Retain blockchain transaction hashes in an anonymized audit log,
    //    stripping all personal data.
    const transactions = await this.prisma.blockchainTransaction.findMany({
      where: { userId },
      select: { id: true, txHash: true, createdAt: true },
    });
    let anonymizedAuditEntries = 0;
    for (const tx of transactions) {
      await this.prisma.anonymizedAuditLog.create({
        data: {
          txHash: tx.txHash,
          occurredAt: tx.createdAt,
          reason: 'GDPR deletion - on-chain reference retained',
        },
      });
      anonymizedAuditEntries += 1;
    }
    if (transactions.length > 0) {
      await this.prisma.blockchainTransaction.updateMany({
        where: { userId },
        data: { userId: null },
      });
      retained.push({
        item: `${transactions.length} Stellar transaction hash(es)`,
        reason:
          'On-chain data cannot be deleted; hashes retained in anonymized audit log with personal data stripped',
      });
    }

    // 4. Delete the user record and remaining personal data.
    await this.prisma.user.delete({ where: { id: userId } });
    deleted.push('Deleted user profile and personal data');

    retained.push({
      item: 'Stellar on-chain data',
      reason: 'Immutable blockchain records cannot be deleted',
    });

    const confirmation: GdprDeletionConfirmation = {
      userId,
      requestedAt: new Date().toISOString(),
      deleted,
      retained,
      revokedQrCodes: qrResult.count,
      petDisposition,
      transferredPets,
      orphanedPets,
      anonymizedAuditEntries,
    };

    this.logger.log(
      `GDPR deletion completed for user ${userId}: ${deleted.length} action(s), ${retained.length} retained item(s)`,
    );

    return confirmation;
  }
}
