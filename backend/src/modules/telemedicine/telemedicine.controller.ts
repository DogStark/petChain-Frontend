import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { Roles } from '../../auth/decorators/roles.decorator';
import { RoleName } from '../../auth/constants/roles.enum';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';
import { TelemedicineService } from './telemedicine.service';
import { BookVideoConsultationDto, ConsultationNotesDto, UpdateTelemedicineAvailabilityDto } from './dto/telemedicine.dto';

/** Telemedicine / video consultations (#1646). */
@Controller('telemedicine')
@UseGuards(JwtAuthGuard)
export class TelemedicineController {
  constructor(private readonly telemedicine: TelemedicineService) {}

  /** Vets offering video consultations. */
  @Get('vets')
  listVets() {
    return this.telemedicine.listVets();
  }

  /** Free video slots for a vet on a UTC day (?date=YYYY-MM-DD). */
  @Get('vets/:vetId/slots')
  slots(@Param('vetId', ParseUUIDPipe) vetId: string, @Query('date') date: string) {
    return this.telemedicine.getSlots(vetId, date);
  }

  @Get('availability/me')
  @UseGuards(RolesGuard)
  @Roles(RoleName.Veterinarian)
  myAvailability(@CurrentUser() user: User) {
    return this.telemedicine.getMyAvailability(user);
  }

  @Put('availability/me')
  @UseGuards(RolesGuard)
  @Roles(RoleName.Veterinarian)
  setMyAvailability(@CurrentUser() user: User, @Body() dto: UpdateTelemedicineAvailabilityDto) {
    return this.telemedicine.setMyAvailability(user, dto);
  }

  @Get('consultations')
  listMine(@CurrentUser() user: User) {
    return this.telemedicine.listMine(user);
  }

  @Post('consultations')
  @HttpCode(HttpStatus.CREATED)
  book(@CurrentUser() user: User, @Body() dto: BookVideoConsultationDto) {
    return this.telemedicine.book(user, dto);
  }

  @Post('consultations/:id/cancel')
  cancel(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.telemedicine.cancel(user, id);
  }

  /** The consulting vet adds post-call notes, which are saved to the pet's medical record. */
  @Post('consultations/:id/notes')
  @UseGuards(RolesGuard)
  @Roles(RoleName.Veterinarian)
  addNotes(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ConsultationNotesDto) {
    return this.telemedicine.addNotes(user, id, dto);
  }
}
