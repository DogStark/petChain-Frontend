import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEnum,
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
import { AppointmentType } from '../entities/appointment.entity';
import { SlotBlockReason } from './slot.entities';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export class SlotWindowDto {
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek: number;

  @Matches(TIME, { message: 'startTime must be HH:mm' })
  startTime: string;

  @Matches(TIME, { message: 'endTime must be HH:mm' })
  endTime: string;
}

/** Replaces a vet's weekly template at the clinic. */
export class SetVetTemplateDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  vetName: string;

  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => SlotWindowDto)
  windows: SlotWindowDto[];
}

export class CreateSlotBlockDto {
  @IsOptional()
  @IsUUID()
  vetId?: string;

  @IsDateString()
  startsAt: string;

  @IsDateString()
  endsAt: string;

  @IsEnum(SlotBlockReason)
  reason: SlotBlockReason;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class TypeDurationDto {
  @IsEnum(AppointmentType)
  appointmentType: AppointmentType;

  @IsInt()
  @Min(5)
  @Max(480)
  durationMinutes: number;
}

export class SetTypeDurationsDto {
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => TypeDurationDto)
  durations: TypeDurationDto[];
}
