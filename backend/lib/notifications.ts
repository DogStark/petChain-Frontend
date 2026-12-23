import { prisma } from '@/lib/prisma';

export interface AppointmentChecklistItem {
  id: string;
  appointmentId: string;
  label: string;
  checked: boolean;
  createdAt: Date;
}

export interface AppointmentChecklistReminder {
  appointmentId: string;
  petId: string;
  ownerId: string;
  vetId: string | null;
  scheduledAt: Date;
  uncheckedItems: AppointmentChecklistItem[];
}

/**
 * Returns appointments starting within the next 24 hours that have at least
 * one unchecked preparation checklist item. Used to send the 24h reminder.
 */
export async function getAppointmentsNeedingChecklistReminder(
  now: Date = new Date()
): Promise<AppointmentChecklistReminder[]> {
  const windowEnd = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  const appointments = await prisma.appointment.findMany({
    where: {
      scheduledAt: { gte: now, lte: windowEnd },
      checklistItems: { some: { checked: false } },
    },
    include: {
      checklistItems: { where: { checked: false } },
      pet: { select: { id: true, ownerId: true } },
    },
  });

  return appointments.map((appointment) => ({
    appointmentId: appointment.id,
    petId: appointment.pet.id,
    ownerId: appointment.pet.ownerId,
    vetId: appointment.vetId ?? null,
    scheduledAt: appointment.scheduledAt,
    uncheckedItems: appointment.checklistItems,
  }));
}

/**
 * Sends the 24-hour preparation reminder notification to the pet owner with
 * the list of unchecked checklist items.
 */
export async function sendAppointmentChecklistReminder(
  reminder: AppointmentChecklistReminder
): Promise<void> {
  const itemLines = reminder.uncheckedItems
    .map((item) => `- ${item.label}`)
    .join('\n');

  const body = `Your appointment is in less than 24 hours. Please complete these preparation items:\n${itemLines}`;

  await prisma.notification.create({
    data: {
      userId: reminder.ownerId,
      type: 'APPOINTMENT_CHECKLIST_REMINDER',
      title: 'Appointment preparation reminder',
      body,
      data: {
        appointmentId: reminder.appointmentId,
        petId: reminder.petId,
        uncheckedItemIds: reminder.uncheckedItems.map((item) => item.id),
      },
    },
  });
}

/**
 * Processes all appointments due for a checklist reminder and sends the
 * corresponding notifications. Intended to be invoked by a scheduled job.
 */
export async function processAppointmentChecklistReminders(
  now: Date = new Date()
): Promise<number> {
  const reminders = await getAppointmentsNeedingChecklistReminder(now);

  for (const reminder of reminders) {
    await sendAppointmentChecklistReminder(reminder);
  }

  return reminders.length;
}
