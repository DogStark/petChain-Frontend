import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../../auth/auth.module';
import { EmailModule } from '../email/email.module';
import { MedicalRecordsModule } from '../medical-records/medical-records.module';
import { Pet } from '../pets/entities/pet.entity';
import { Vet } from '../vets/entities/vet.entity';
import { TelemedicineAvailability } from './entities/telemedicine-availability.entity';
import { VideoConsultation } from './entities/video-consultation.entity';
import { TelemedicineController } from './telemedicine.controller';
import { TelemedicineService } from './telemedicine.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([TelemedicineAvailability, VideoConsultation, Vet, Pet]),
    ConfigModule,
    AuthModule,
    EmailModule,
    MedicalRecordsModule,
  ],
  controllers: [TelemedicineController],
  providers: [TelemedicineService],
  exports: [TelemedicineService],
})
export class TelemedicineModule {}
