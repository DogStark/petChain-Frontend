import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MulterModule } from '@nestjs/platform-express';
import { Pet } from './entities/pet.entity';
import { Breed } from './entities/breed.entity';
import { PetPhoto } from './entities/pet-photo.entity';
import { PetShare } from './entities/pet-share.entity';
import { TimelineShare } from './entities/timeline-share.entity';
import { PetSitterAccess } from './entities/pet-sitter-access.entity';
import { PetSitterAccessEvent } from './entities/pet-sitter-access-event.entity';
import { PetSitterAccessService } from './services/pet-sitter-access.service';
import {
  PetSitterAccessController,
  PublicSitterAccessController,
} from './controllers/pet-sitter-access.controller';
import { PetsService } from './pets.service';
import { PetPhotosService } from './pet-photos.service';
import { BreedsService } from './breeds.service';
import { PetsController } from './pets.controller';
import { PetPhotosController } from './pet-photos.controller';
import { BreedsController } from './breeds.controller';
import { BreedsSeeder } from './seeds/breeds.seed';
import { ProcessingModule } from '../processing/processing.module';
import { CdnModule } from '../cdn/cdn.module';
import { LostPetsModule } from '../lost-pets/lost-pets.module';
import { AuthModule } from '../../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { RedisCacheModule } from '../cache/cache.module';

// Timeline-related imports
import { Vaccination } from '../vaccinations/entities/vaccination.entity';
import { MedicalRecord } from '../medical-records/entities/medical-record.entity';
import { Prescription } from '../prescriptions/entities/prescription.entity';
import { Appointment } from '../appointments/entities/appointment.entity';
import { Allergy } from '../allergies/entities/allergy.entity';
import { PetTimelineService } from './services/pet-timeline.service';
import { PetTimelineController } from './controllers/pet-timeline.controller';
import { SharedTimelineController } from './controllers/shared-timeline.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Pet,
      Breed,
      PetPhoto,
      PetShare,
      TimelineShare,
      PetSitterAccess,
      PetSitterAccessEvent,
      Vaccination,
      MedicalRecord,
      Prescription,
      Appointment,
      Allergy,
    ]),
    MulterModule.register({ storage: require('multer').memoryStorage() }),
    ProcessingModule,
    CdnModule,
    forwardRef(() => LostPetsModule),
    AuthModule,
    UsersModule,
    RedisCacheModule,
  ],
  controllers: [
    PetsController,
    PetPhotosController,
    BreedsController,
    PetTimelineController,
    SharedTimelineController,
    PetSitterAccessController,
    PublicSitterAccessController,
  ],
  providers: [
    PetsService,
    PetPhotosService,
    BreedsService,
    BreedsSeeder,
    PetTimelineService,
    PetSitterAccessService,
  ],
  exports: [PetsService, PetPhotosService, BreedsService, PetTimelineService],
})
export class PetsModule {}
