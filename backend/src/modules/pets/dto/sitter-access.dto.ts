import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class SitterFeedingScheduleEntryDto {
  /** 24-hour clock time, e.g. "07:30". */
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'time must be HH:mm (24-hour)' })
  time: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  food: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  amount?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class SitterEmergencyContactDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  phone: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  relationship?: string;
}

export class SitterVetDetailsDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  clinicName: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  phone: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class CreateSitterAccessDto {
  /** When the link stops working (ISO 8601). Must be in the future, at most 90 days ahead. */
  @IsDateString()
  expiresAt: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  sitterName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  careInstructions?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => SitterFeedingScheduleEntryDto)
  feedingSchedule?: SitterFeedingScheduleEntryDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => SitterEmergencyContactDto)
  emergencyContacts?: SitterEmergencyContactDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => SitterVetDetailsDto)
  vetDetails?: SitterVetDetailsDto;
}

export type SitterAccessStatus = 'active' | 'expired' | 'revoked';

/** Owner-facing summary of a link. The token itself is only ever returned on creation. */
export interface SitterAccessSummary {
  id: string;
  petId: string;
  sitterName: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  status: SitterAccessStatus;
  viewCount: number;
  lastViewedAt: Date | null;
  createdAt: Date;
}

export interface CreatedSitterAccess extends SitterAccessSummary {
  /** Raw access token. Shown once; only its hash is stored. */
  token: string;
}

/** What a sitter sees through the link: care data only, no owner account details. */
export interface SitterCareView {
  petName: string;
  species: string;
  sitterName: string | null;
  careInstructions: string | null;
  feedingSchedule: SitterFeedingScheduleEntryDto[];
  emergencyContacts: SitterEmergencyContactDto[];
  vetDetails: SitterVetDetailsDto | null;
  expiresAt: Date;
}

export interface SitterAccessEventView {
  id: string;
  viewedAt: Date;
  userAgent: string | null;
}
