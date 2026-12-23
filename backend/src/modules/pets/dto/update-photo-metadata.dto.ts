import { IsDateString, IsEnum, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';
import { PhotoHealthCategory } from '../entities/pet-photo.entity';

/** Optional date / caption / health tag for a gallery photo (#1644). Send null to clear a field. */
export class UpdatePhotoMetadataDto {
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsDateString()
  takenAt?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(280)
  caption?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsEnum(PhotoHealthCategory)
  healthCategory?: PhotoHealthCategory | null;
}
