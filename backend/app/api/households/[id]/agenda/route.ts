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
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const householdId = params.id;

    const membership = await prisma.householdMember.findFirst({
      where: {
        householdId,
        userId: session.user.id,
      },
    });

    if (!membership) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const petId = searchParams.get('petId');
    const memberId = searchParams.get('memberId');
    const from = searchParams.get('from');
    const to = searchParams.get('to');

    const pets = await prisma.pet.findMany({
      where: { householdId },
      select: { id: true },
    });
    const petIds = pets.map((p) => p.id);

    const where: Record<string, unknown> = {
      petId: petId ? petId : { in: petIds },
    };

    if (memberId) {
      where.assignedToId = memberId;
    }

    if (from || to) {
      const dueDate: Record<string, Date> = {};
      if (from) dueDate.gte = new Date(from);
      if (to) dueDate.lte = new Date(to);
      where.dueDate = dueDate;
    }

    const tasks = await prisma.careTask.findMany({
      where,
      include: {
        pet: { select: { id: true, name: true } },
        assignedTo: { select: { id: true, name: true, email: true } },
      },
      orderBy: { dueDate: 'asc' },
    });

    const agenda = tasks.map((task) => ({
      id: task.id,
      title: task.title,
      description: task.description,
      dueDate: task.dueDate,
      completed: task.completed,
      pet: task.pet,
      assignedTo: task.assignedTo,
    }));

    return NextResponse.json({ agenda });
  } catch (error) {
    console.error('Error fetching household agenda:', error);
    return NextResponse.json(
      { error: 'Failed to fetch household agenda' },
      { status: 500 }
    );
  }
}
