import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const appointment = await prisma.appointment.findUnique({
      where: { id: params.id },
      include: {
        pet: true,
        vet: true,
        checklistItems: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!appointment) {
      return NextResponse.json({ error: 'Appointment not found' }, { status: 404 });
    }

    return NextResponse.json(appointment);
  } catch (error) {
    console.error('Error fetching appointment:', error);
    return NextResponse.json(
      { error: 'Failed to fetch appointment' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { status, notes, checklistItems } = body;

    const appointment = await prisma.appointment.findUnique({
      where: { id: params.id },
      include: { pet: true },
    });

    if (!appointment) {
      return NextResponse.json({ error: 'Appointment not found' }, { status: 404 });
    }

    const updateData: Record<string, unknown> = {};
    if (status !== undefined) updateData.status = status;
    if (notes !== undefined) updateData.notes = notes;

    const updated = await prisma.appointment.update({
      where: { id: params.id },
      data: updateData,
      include: {
        pet: true,
        vet: true,
        checklistItems: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (Array.isArray(checklistItems)) {
      for (const item of checklistItems) {
        if (item.id) {
          await prisma.appointmentChecklistItem.update({
            where: { id: item.id },
            data: { completed: Boolean(item.completed) },
          });
        } else if (item.label) {
          await prisma.appointmentChecklistItem.create({
            data: {
              appointmentId: params.id,
              label: item.label,
              completed: Boolean(item.completed),
            },
          });
        }
      }
    }

    const refreshed = await prisma.appointment.findUnique({
      where: { id: params.id },
      include: {
        pet: true,
        vet: true,
        checklistItems: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    return NextResponse.json(refreshed ?? updated);
  } catch (error) {
    console.error('Error updating appointment:', error);
    return NextResponse.json(
      { error: 'Failed to update appointment' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await prisma.appointment.delete({
      where: { id: params.id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting appointment:', error);
    return NextResponse.json(
      { error: 'Failed to delete appointment' },
      { status: 500 }
    );
  }
}
