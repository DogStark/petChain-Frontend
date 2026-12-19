import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

type ChecklistItem = {
  id: string;
  text: string;
  checked: boolean;
  createdAt: string;
};

function parseChecklist(raw: unknown): ChecklistItem[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw as ChecklistItem[];
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as ChecklistItem[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

async function loadAppointment(id: string) {
  return prisma.appointment.findUnique({
    where: { id },
    include: {
      pet: { select: { id: true, ownerId: true, name: true } },
      vet: { select: { id: true, userId: true } },
    },
  });
}

function canAccess(
  appointment: NonNullable<Awaited<ReturnType<typeof loadAppointment>>>,
  userId: string,
  role?: string
) {
  if (role === 'VET' || role === 'ADMIN') return true;
  return appointment.pet?.ownerId === userId;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const appointment = await loadAppointment(params.id);
  if (!appointment) {
    return NextResponse.json({ error: 'Appointment not found' }, { status: 404 });
  }

  if (!canAccess(appointment, session.user.id, session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const items = parseChecklist((appointment as any).preparationChecklist);
  const completed = items.filter((i) => i.checked).length;

  return NextResponse.json({
    items,
    total: items.length,
    completed,
    isComplete: items.length > 0 && completed === items.length,
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const appointment = await loadAppointment(params.id);
  if (!appointment) {
    return NextResponse.json({ error: 'Appointment not found' }, { status: 404 });
  }

  if (!canAccess(appointment, session.user.id, session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text) {
    return NextResponse.json({ error: 'Checklist item text is required' }, { status: 400 });
  }

  const items = parseChecklist((appointment as any).preparationChecklist);
  const newItem: ChecklistItem = {
    id: crypto.randomUUID(),
    text,
    checked: false,
    createdAt: new Date().toISOString(),
  };
  const updated = [...items, newItem];

  await prisma.appointment.update({
    where: { id: params.id },
    data: { preparationChecklist: updated } as any,
  });

  return NextResponse.json({ item: newItem, items: updated }, { status: 201 });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const appointment = await loadAppointment(params.id);
  if (!appointment) {
    return NextResponse.json({ error: 'Appointment not found' }, { status: 404 });
  }

  if (!canAccess(appointment, session.user.id, session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const itemId = typeof body?.itemId === 'string' ? body.itemId : '';
  if (!itemId) {
    return NextResponse.json({ error: 'itemId is required' }, { status: 400 });
  }

  const items = parseChecklist((appointment as any).preparationChecklist);
  const idx = items.findIndex((i) => i.id === itemId);
  if (idx === -1) {
    return NextResponse.json({ error: 'Checklist item not found' }, { status: 404 });
  }

  const updated = items.map((item, i) =>
    i === idx
      ? { ...item, checked: typeof body?.checked === 'boolean' ? body.checked : !item.checked }
      : item
  );

  await prisma.appointment.update({
    where: { id: params.id },
    data: { preparationChecklist: updated } as any,
  });

  const completed = updated.filter((i) => i.checked).length;
  return NextResponse.json({
    items: updated,
    total: updated.length,
    completed,
    isComplete: updated.length > 0 && completed === updated.length,
  });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const appointment = await loadAppointment(params.id);
  if (!appointment) {
    return NextResponse.json({ error: 'Appointment not found' }, { status: 404 });
  }

  if (!canAccess(appointment, session.user.id, session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const itemId = searchParams.get('itemId');
  if (!itemId) {
    return NextResponse.json({ error: 'itemId is required' }, { status: 400 });
  }

  const items = parseChecklist((appointment as any).preparationChecklist);
  const updated = items.filter((i) => i.id !== itemId);

  await prisma.appointment.update({
    where: { id: params.id },
    data: { preparationChecklist: updated } as any,
  });

  return NextResponse.json({ items: updated });
}
