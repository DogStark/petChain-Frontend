import { EventEmitter2 } from '@nestjs/event-emitter';
import { ClinicDomainEvent, MedicalRecordEventPayload } from '../vet-clinics/webhooks/clinic-webhook-events';
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { normalizePagination, Paginated, PaginationQueryDto, toPaginated } from '../../common/pagination/pagination';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, ILike, FindOptionsWhere } from 'typeorm';
import * as QRCode from 'qrcode';
import * as crypto from 'crypto';
import { MedicalRecord } from './entities/medical-record.entity';
import { RecordTemplate } from './entities/record-template.entity';
import { RecordVersion } from './entities/record-version.entity';
import { CreateMedicalRecordDto } from './dto/create-medical-record.dto';
import { UpdateMedicalRecordDto } from './dto/update-medical-record.dto';
import { AppendRecordDto } from './dto/append-record.dto';
import { SearchMedicalRecordsDto } from './dto/search-medical-records.dto';
import {
  VerifyRecordDto,
  RevokeVerificationDto,
} from './dto/verify-record.dto';
import { PetSpecies } from '../pets/entities/pet.entity';
import { RecordType } from './entities/medical-record.entity';
import { AuditService } from '../audit/audit.service';
import { AuditAction } from '../audit/entities/audit-log.entity';
import { HashAnchoringService } from '../blockchain/hash-anchoring.service';

@Injectable()
export class MedicalRecordsService {
  constructor(
    @InjectRepository(MedicalRecord)
    private readonly medicalRecordRepository: Repository<MedicalRecord>,
    @InjectRepository(RecordTemplate)
    private readonly templateRepository: Repository<RecordTemplate>,
    @InjectRepository(RecordVersion)
    private readonly versionRepository: Repository<RecordVersion>,
    private readonly auditService: AuditService,
    @Optional() private readonly hashAnchoringService?: HashAnchoringService,
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  async create(
    createMedicalRecordDto: CreateMedicalRecordDto,
    userId?: string,
  ): Promise<MedicalRecord> {
    const record = this.medicalRecordRepository.create(createMedicalRecordDto);
    const savedRecord = await this.medicalRecordRepository.save(record);

    // Generate QR code
    await this.generateQRCode(savedRecord.id);

    // Create initial version snapshot
    await this.createVersionSnapshot(
      savedRecord.id,
      1,
      userId,
      'Initial creation',
    );

    // Audit log
    if (userId) {
      await this.auditService.log(
        userId,
        'medical_record',
        savedRecord.id,
        AuditAction.CREATE,
      );
    }

    // Queue blockchain anchor (fire-and-forget)
    this.hashAnchoringService?.queueAnchor(savedRecord.id).catch(() => null);

    // Notify clinic integrations (webhooks, #1648).
    const recordEvent: MedicalRecordEventPayload = {
      medicalRecordId: savedRecord.id,
      petId: savedRecord.petId,
      vetId: savedRecord.vetId ?? null,
      recordType: savedRecord.recordType,
      visitDate: savedRecord.visitDate,
    };
    try {
      this.events?.emit(ClinicDomainEvent.MEDICAL_RECORD_CREATED, recordEvent);
    } catch {
      // Integrations must never break record creation.
    }

    return this.findOne(savedRecord.id);
  }

  /** Paginated list (#1653): ?page=&limit= or ?after=, default 20, max 100. */
  async findPaginated(
    query: PaginationQueryDto,
    petId?: string,
    recordType?: RecordType,
    startDate?: string,
    endDate?: string,
  ): Promise<Paginated<MedicalRecord>> {
    const window = normalizePagination(query);
    const qb = this.medicalRecordRepository
      .createQueryBuilder('record')
      .leftJoinAndSelect('record.pet', 'pet')
      .leftJoinAndSelect('record.vet', 'vet')
      .leftJoinAndSelect('record.verifiedByVet', 'verifiedByVet')
      .orderBy('record.visitDate', 'DESC')
      .addOrderBy('record.id', 'ASC');

    if (petId) qb.andWhere('record.petId = :petId', { petId });
    if (recordType) qb.andWhere('record.recordType = :recordType', { recordType });
    if (startDate && endDate) {
      qb.andWhere('record.visitDate BETWEEN :startDate AND :endDate', {
        startDate: new Date(startDate),
        endDate: new Date(endDate),
      });
    }

    const [data, total] = await qb.skip(window.skip).take(window.limit).getManyAndCount();
    return toPaginated(data, total, window);
  }

  async findAll(
    petId?: string,
    recordType?: RecordType,
    startDate?: string,
    endDate?: string,
  ): Promise<MedicalRecord[]> {
    // Optimized: Use QueryBuilder with explicit joins to avoid N+1
    const qb = this.medicalRecordRepository
      .createQueryBuilder('record')
      .leftJoinAndSelect('record.pet', 'pet')
      .leftJoinAndSelect('record.vet', 'vet')
      .leftJoinAndSelect('record.verifiedByVet', 'verifiedByVet')
      .orderBy('record.visitDate', 'DESC');

    if (petId) {
      qb.andWhere('record.petId = :petId', { petId });
    }

    if (recordType) {
      qb.andWhere('record.recordType = :recordType', { recordType });
    }

    if (startDate && endDate) {
      qb.andWhere('record.visitDate BETWEEN :startDate AND :endDate', {
        startDate: new Date(startDate),
        endDate: new Date(endDate),
      });
    }

    return await qb.getMany();
  }

  async search(dto: SearchMedicalRecordsDto): Promise<MedicalRecord[]> {
    const qb = this.medicalRecordRepository
      .createQueryBuilder('record')
      .leftJoinAndSelect('record.pet', 'pet')
      .leftJoinAndSelect('record.vet', 'vet')
      .leftJoinAndSelect('record.verifiedByVet', 'verifiedByVet')
      .orderBy('record.visitDate', 'DESC');

    if (dto.q) {
      qb.andWhere(
        '(record.diagnosis ILIKE :q OR record.treatment ILIKE :q OR record.notes ILIKE :q)',
        { q: `%${dto.q}%` },
      );
    }
    if (dto.petId) {
      qb.andWhere('record.petId = :petId', { petId: dto.petId });
    }
    if (dto.recordType) {
      qb.andWhere('record.recordType = :recordType', {
        recordType: dto.recordType,
      });
    }
    if (dto.vetId) {
      qb.andWhere('record.vetId = :vetId', { vetId: dto.vetId });
    }
    if (dto.verified !== undefined) {
      qb.andWhere('record.verified = :verified', { verified: dto.verified });
    }
    if (dto.startDate) {
      qb.andWhere('record.visitDate >= :startDate', {
        startDate: new Date(dto.startDate),
      });
    }
    if (dto.endDate) {
      qb.andWhere('record.visitDate <= :endDate', {
        endDate: new Date(dto.endDate),
      });
    }

    return qb.getMany();
  }

  /** Append-only: adds a timestamped observation to notes, snapshots version */
  async append(
    id: string,
    dto: AppendRecordDto,
    userId?: string,
  ): Promise<MedicalRecord> {
    const record = await this.findOne(id);
    await this.createVersionSnapshot(
      id,
      record.version,
      userId,
      'Observation appended',
    );

    const entry = `[${new Date().toISOString()}${userId ? ` by ${userId}` : ''}]: ${dto.observation}`;
    record.notes = record.notes ? `${record.notes}\n${entry}` : entry;

    const saved = await this.medicalRecordRepository.save(record);
    if (userId)
      await this.auditService.log(
        userId,
        'medical_record',
        id,
        AuditAction.UPDATE,
      );
    this.hashAnchoringService?.queueAnchor(id).catch(() => null);
    return saved;
  }

  async findOne(id: string): Promise<MedicalRecord> {
    // Optimized: Use QueryBuilder with explicit joins
    const record = await this.medicalRecordRepository
      .createQueryBuilder('record')
      .leftJoinAndSelect('record.pet', 'pet')
      .leftJoinAndSelect('record.vet', 'vet')
      .leftJoinAndSelect('record.verifiedByVet', 'verifiedByVet')
      .where('record.id = :id', { id })
      .getOne();

    if (!record) {
      throw new NotFoundException(`Medical record with ID ${id} not found`);
    }

    return record;
  }

  async findByIds(ids: string[]): Promise<MedicalRecord[]> {
    if (!ids.length) return [];

    // Optimized: Single query with explicit joins for multiple records
    const records = await this.medicalRecordRepository
      .createQueryBuilder('record')
      .leftJoinAndSelect('record.pet', 'pet')
      .leftJoinAndSelect('record.vet', 'vet')
      .leftJoinAndSelect('record.verifiedByVet', 'verifiedByVet')
      .where('record.id IN (:...ids)', { ids })
      .orderBy('record.visitDate', 'DESC')
      .getMany();

    return records;
  }

  async update(
    id: string,
    updateMedicalRecordDto: UpdateMedicalRecordDto,
    userId?: string,
  ): Promise<MedicalRecord> {
    const record = await this.findOne(id);

    // If verified, prevent modification unless explicitly allowed
    if (record.verified) {
      throw new ForbiddenException(
        'Cannot modify a verified medical record. Revoke verification first.',
      );
    }

    // Save version snapshot before updating
    const { changeReason, ...updateData } = updateMedicalRecordDto;
    await this.createVersionSnapshot(
      id,
      record.version,
      userId,
      changeReason || 'Record updated',
    );

    Object.assign(record, updateData);
    const updated = await this.medicalRecordRepository.save(record);

    // Audit log
    if (userId) {
      await this.auditService.log(
        userId,
        'medical_record',
        id,
        AuditAction.UPDATE,
      );
    }

    // Re-anchor updated record (fire-and-forget)
    this.hashAnchoringService?.queueAnchor(id).catch(() => null);

    return updated;
  }

  async remove(id: string, userId?: string): Promise<void> {
    const record = await this.findOne(id);

    if (record.verified) {
      throw new ForbiddenException(
        'Cannot delete a verified medical record. Revoke verification first.',
      );
    }

    await this.medicalRecordRepository.softRemove(record);

    // Audit log
    if (userId) {
      await this.auditService.log(
        userId,
        'medical_record',
        id,
        AuditAction.DELETE,
      );
    }
  }

  // --- Vet Verification / Signature ---

  async verifyRecord(
    id: string,
    verifyRecordDto: VerifyRecordDto,
    userId?: string,
  ): Promise<MedicalRecord> {
    const record = await this.findOne(id);

    if (record.verified) {
      throw new BadRequestException('Record is already verified.');
    }

    // Generate cryptographic signature hash
    const signaturePayload = [
      record.id,
      record.petId,
      record.vetId,
      record.diagnosis,
      record.treatment,
      record.visitDate,
      verifyRecordDto.vetId,
      verifyRecordDto.digitalSignature,
    ].join('|');

    const signatureHash = crypto
      .createHash('sha256')
      .update(signaturePayload)
      .digest('hex');

    record.verified = true;
    record.verifiedAt = new Date();
    record.verifiedByVetId = verifyRecordDto.vetId;
    record.digitalSignature = signatureHash;

    if (verifyRecordDto.notes) {
      record.notes = record.notes
        ? `${record.notes}\n[Verification Note]: ${verifyRecordDto.notes}`
        : `[Verification Note]: ${verifyRecordDto.notes}`;
    }

    const saved = await this.medicalRecordRepository.save(record);

    // Audit log
    if (userId) {
      await this.auditService.log(
        userId,
        'medical_record',
        id,
        AuditAction.UPDATE,
      );
    }

    return saved;
  }

  async revokeVerification(
    id: string,
    revokeDto: RevokeVerificationDto,
    userId?: string,
  ): Promise<MedicalRecord> {
    const record = await this.findOne(id);

    if (!record.verified) {
      throw new BadRequestException('Record is not currently verified.');
    }

    // Save version snapshot before revoking
    await this.createVersionSnapshot(
      id,
      record.version,
      userId,
      `Verification revoked: ${revokeDto.reason}`,
    );

    record.verified = false;
    record.verifiedAt = null;
    record.verifiedByVetId = null;
    record.digitalSignature = null;

    const saved = await this.medicalRecordRepository.save(record);

    // Audit log
    if (userId) {
      await this.auditService.log(
        userId,
        'medical_record',
        id,
        AuditAction.UPDATE,
      );
    }

    return saved;
  }

  // --- Record Versioning ---

  private async createVersionSnapshot(
    recordId: string,
    version: number,
    changedBy?: string,
    changeReason?: string,
  ): Promise<RecordVersion> {
    const record = await this.medicalRecordRepository.findOne({
      where: { id: recordId },
    });

    if (!record) {
      throw new NotFoundException(
        `Medical record with ID ${recordId} not found`,
      );
    }

    const snapshot = { ...record };
    delete (snapshot as any).deletedAt;

    const versionEntry = this.versionRepository.create({
      recordId,
      version,
      snapshot,
      changedBy: changedBy || null,
      changeReason: changeReason || null,
    });

    return await this.versionRepository.save(versionEntry);
  }

  async getRecordVersions(recordId: string): Promise<RecordVersion[]> {
    // Ensure the record exists
    await this.findOne(recordId);

    return await this.versionRepository.find({
      where: { recordId },
      order: { version: 'DESC' },
    });
  }

  async getRecordVersion(
    recordId: string,
    versionId: string,
  ): Promise<RecordVersion> {
    const version = await this.versionRepository.findOne({
      where: { id: versionId, recordId },
    });

    if (!version) {
      throw new NotFoundException(
        `Version ${versionId} not found for record ${recordId}`,
      );
    }

    return version;
  }

  // --- QR Code ---

  async generateQRCode(recordId: string): Promise<string> {
    const record = await this.findOne(recordId);

    // Create shareable URL
    const shareUrl = `${process.env.APP_URL || 'http://localhost:3000'}/medical-records/share/${recordId}`;

    // Generate QR code as data URL
    const qrCodeDataUrl = await QRCode.toDataURL(shareUrl);

    // Update record with QR code
    record.qrCode = qrCodeDataUrl;
    await this.medicalRecordRepository.save(record);

    return qrCodeDataUrl;
  }

  async getQRCode(recordId: string): Promise<string> {
    const record = await this.findOne(recordId);

    if (!record.qrCode) {
      return await this.generateQRCode(recordId);
    }

    return record.qrCode;
  }

  // --- Record Templates ---

  async getTemplatesByPetType(petType: PetSpecies): Promise<RecordTemplate[]> {
    return await this.templateRepository.find({
      where: { petType, isActive: true },
    });
  }

  async createTemplate(
    petType: PetSpecies,
    recordType: RecordType,
    templateFields: Record<string, any>,
    description?: string,
  ): Promise<RecordTemplate> {
    const template = this.templateRepository.create({
      petType,
      recordType,
      templateFields,
      description,
    });

    return await this.templateRepository.save(template);
  }

  // --- Attachments ---

  async saveAttachment(file: Express.Multer.File): Promise<string> {
    // Validate file type for HIPAA compliance
    const allowedMimeTypes = [
      'image/jpeg',
      'image/png',
      'image/gif',
      'image/webp',
      'application/pdf',
      'application/dicom',
      'text/plain',
    ];

    if (!allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(
        `File type ${file.mimetype} is not allowed. Allowed types: ${allowedMimeTypes.join(', ')}`,
      );
    }

    // Validate file size (max 50MB)
    const maxSize = 50 * 1024 * 1024;
    if (file.size > maxSize) {
      throw new BadRequestException(
        `File size exceeds maximum allowed size of 50MB.`,
      );
    }

    // Generate unique filename with encryption-safe naming
    const filename = `${crypto.randomUUID()}-${file.originalname}`;
    const filepath = `uploads/medical-records/${filename}`;

    // In production, upload to encrypted cloud storage here
    return filepath;
  }
}
