import { Controller, Post, Body, Req, HttpException, HttpStatus } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface GdprDeletionRequest {
  userId: string;
  petDisposition: 'transfer' | 'orphan';
  transferToUserId?: string;
}

export interface GdprDeletionConfirmation {
  userId: string;
  deleted: string[];
  notDeleted: { item: string; reason: string }[];
  anonymizedAuditLog: { transactionHash: string; recordedAt: string }[];
  completedAt: string;
}

@Controller('gdpr')
export class GdprController {
  constructor(private readonly prisma: PrismaService) {}

  @Post('deletion-request')
  async requestDeletion(@Body() body: GdprDeletionRequest, @Req() req: any): Promise<GdprDeletionConfirmation> {
    const { userId, petDisposition, transferToUserId } = body;

    if (!userId) {
      throw new HttpException('userId is required', HttpStatus.BAD_REQUEST);
    }
    if (petDisposition !== 'transfer' && petDisposition !== 'orphan') {
      throw new HttpException('petDisposition must be "transfer" or "orphan"', HttpStatus.BAD_REQUEST);
    }
    if (petDisposition === 'transfer' && !transferToUserId) {
      throw new HttpException('transferToUserId is required when petDisposition is "transfer"', HttpStatus.BAD_REQUEST);
    }

    const deleted: string[] = [];
    const notDeleted: { item: string; reason: string }[] = [];
    const anonymizedAuditLog: { transactionHash: string; recordedAt: string }[] = [];

    // 1. Revoke all QR codes linked to the user.
    const qrCodes = await this.prisma.qRCode.findMany({ where: { userId } });
    if (qrCodes.length > 0) {
      await this.prisma.qRCode.updateMany({
        where: { userId },
        data: { revoked: true, revokedAt: new Date(), userId: null },
      });
      deleted.push(`Revoked ${qrCodes.length} QR code(s) linked to the user`);
    } else {
      deleted.push('No QR codes linked to the user');
    }

    // 2. Transfer or orphan all pet records linked to the user.
    const pets = await this.prisma.pet.findMany({ where: { ownerId: userId } });
    if (pets.length > 0) {
      if (petDisposition === 'transfer') {
        await this.prisma.pet.updateMany({
          where: { ownerId: userId },
          data: { ownerId: transferToUserId },
        });
        deleted.push(`Transferred ${pets.length} pet record(s) to user ${transferToUserId}`);
      } else {
        await this.prisma.pet.updateMany({
          where: { ownerId: userId },
          data: { ownerId: null, orphanedAt: new Date() },
        });
        deleted.push(`Orphaned ${pets.length} pet record(s)`);
      }
    } else {
      deleted.push('No pet records linked to the user');
    }

    // 3. Retain blockchain transaction hashes in an anonymized audit log, stripping personal data.
    const transactions = await this.prisma.blockchainTransaction.findMany({
      where: { userId },
      select: { transactionHash: true, createdAt: true },
    });
    if (transactions.length > 0) {
      await this.prisma.anonymizedAuditLog.createMany({
        data: transactions.map((tx) => ({
          transactionHash: tx.transactionHash,
          recordedAt: tx.createdAt,
          userId: null,
        })),
      });
      anonymizedAuditLog.push(
        ...transactions.map((tx) => ({
          transactionHash: tx.transactionHash,
          recordedAt: tx.createdAt.toISOString(),
        })),
      );
      deleted.push(`Anonymized ${transactions.length} blockchain transaction hash(es) into audit log`);
      notDeleted.push({
        item: 'Stellar on-chain transaction data',
        reason: 'On-chain data is immutable and cannot be deleted; only off-chain links and identifiers were severed',
      });
    }

    // 4. Delete remaining personal database records.
    await this.prisma.user.delete({ where: { id: userId } });
    deleted.push('Deleted user personal database record');

    return {
      userId,
      deleted,
      notDeleted,
      anonymizedAuditLog,
      completedAt: new Date().toISOString(),
    };
  }
}
