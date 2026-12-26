import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../../auth/guards/roles.guard';
import { Roles } from '../../../auth/decorators/roles.decorator';
import { RoleName } from '../../../auth/constants/roles.enum';
import { AppointmentType } from '../entities/appointment.entity';
import { VetClinicsService } from '../vet-clinics.service';
import { SlotManagementService } from './slot-management.service';
import { CreateSlotBlockDto, SetTypeDurationsDto, SetVetTemplateDto } from './slot.dto';

/** Clinic admin slot management (#1655). Reads of availability stay public. */
@Controller('vet-clinics/:clinicId/slots')
export class SlotManagementController {
  constructor(
    private readonly slots: SlotManagementService,
    private readonly clinics: VetClinicsService,
  ) {}

  @Get('available')
  available(
    @Param('clinicId', ParseUUIDPipe) clinicId: string,
    @Query('date') date: string,
    @Query('type') type?: AppointmentType,
    @Query('vetId') vetId?: string,
  ) {
    return this.slots.getAvailableSlots(clinicId, date, type, vetId);
  }

  @Get('templates')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.Veterinarian, RoleName.Admin)
  templates(@Param('clinicId', ParseUUIDPipe) clinicId: string) {
    return this.slots.listTemplates(clinicId);
  }

  @Put('templates/:vetId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.Veterinarian, RoleName.Admin)
  async setTemplate(
    @Param('clinicId', ParseUUIDPipe) clinicId: string,
    @Param('vetId', ParseUUIDPipe) vetId: string,
    @Body() dto: SetVetTemplateDto,
  ) {
    await this.clinics.findOne(clinicId);
    return this.slots.setVetTemplate(clinicId, vetId, dto);
  }

  @Get('blocks')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.Veterinarian, RoleName.Admin)
  blocks(@Param('clinicId', ParseUUIDPipe) clinicId: string) {
    return this.slots.listBlocks(clinicId);
  }

  @Post('blocks')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.Veterinarian, RoleName.Admin)
  createBlock(@Param('clinicId', ParseUUIDPipe) clinicId: string, @Body() dto: CreateSlotBlockDto) {
    return this.slots.createBlock(clinicId, dto);
  }

  @Delete('blocks/:blockId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.Veterinarian, RoleName.Admin)
  removeBlock(
    @Param('clinicId', ParseUUIDPipe) clinicId: string,
    @Param('blockId', ParseUUIDPipe) blockId: string,
  ) {
    return this.slots.removeBlock(clinicId, blockId);
  }

  @Get('durations')
  durations(@Param('clinicId', ParseUUIDPipe) clinicId: string) {
    return this.slots.getDurations(clinicId);
  }

  @Put('durations')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.Veterinarian, RoleName.Admin)
  setDurations(@Param('clinicId', ParseUUIDPipe) clinicId: string, @Body() dto: SetTypeDurationsDto) {
    return this.slots.setDurations(clinicId, dto.durations);
  }

  @Get('occupancy')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleName.Veterinarian, RoleName.Admin)
  occupancy(@Param('clinicId', ParseUUIDPipe) clinicId: string, @Query('weekStart') weekStart: string) {
    return this.slots.getWeeklyOccupancy(clinicId, weekStart);
  }
}
