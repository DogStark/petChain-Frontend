import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export class TelemedicineSlotDto {
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek: number;

  @Matches(TIME, { message: 'startTime must be HH:mm (UTC)' })
  startTime: string;

  @Matches(TIME, { message: 'endTime must be HH:mm (UTC)' })
  endTime: string;

  @IsOptional()
  @IsIn([15, 20, 30, 45, 60])
  slotMinutes?: number;
}

/** A vet marks themselves available (or not) for video consultations. */
export class UpdateTelemedicineAvailabilityDto {
  @IsBoolean()
  offersTelemedicine: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => TelemedicineSlotDto)
  slots?: TelemedicineSlotDto[];
}

export class BookVideoConsultationDto {
  @IsUUID()
  petId: string;

  @IsUUID()
  vetId: string;

  /** Start of one of the vet's free telemedicine slots (ISO 8601). */
  @IsDateString()
  scheduledAt: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ConsultationNotesDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  diagnosis: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  treatment: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;
}
