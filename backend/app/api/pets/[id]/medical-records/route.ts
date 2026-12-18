import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export type DoseStatus = 'given' | 'skipped' | 'due' | 'overdue';

export interface MedicationDose {
  id: string;
  medicationId: string;
  medicationName: string;
  date: string;
  status: DoseStatus;
  notes?: string | null;
}

export interface MedicationSummary {
  id: string;
  name: string;
  dosage?: string | null;
  frequency?: string | null;
}

function computeStatus(
  recordedStatus: string | null | undefined,
  scheduledDate: Date,
  now: Date
): DoseStatus {
  if (recordedStatus === 'given') return 'given';
  if (recordedStatus === 'skipped') return 'skipped';
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfScheduled = new Date(
    scheduledDate.getFullYear(),
    scheduledDate.getMonth(),
    scheduledDate.getDate()
  );
  if (startOfScheduled.getTime() < startOfToday.getTime()) return 'overdue';
  return 'due';
}

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const petId = params.id;
    const { searchParams } = new URL(request.url);
    const monthParam = searchParams.get('month'); // YYYY-MM
    const medicationId = searchParams.get('medicationId');
    const format = searchParams.get('format'); // 'csv' | 'pdf' | null

    const now = new Date();
    let year = now.getFullYear();
    let month = now.getMonth();
    if (monthParam && /^\d{4}-\d{2}$/.test(monthParam)) {
      const [y, m] = monthParam.split('-').map(Number);
      year = y;
      month = m - 1;
    }

    const rangeStart = new Date(year, month, 1);
    const rangeEnd = new Date(year, month + 1, 1);

    const medications = await prisma.medication.findMany({
      where: {
        petId,
        ...(medicationId ? { id: medicationId } : {}),
      },
      select: {
        id: true,
        name: true,
        dosage: true,
        frequency: true,
      },
    });

    const medicationIds = medications.map((m) => m.id);

    const administrations = await prisma.medicationAdministration.findMany({
      where: {
        medicationId: { in: medicationIds },
        scheduledDate: { gte: rangeStart, lt: rangeEnd },
      },
      orderBy: { scheduledDate: 'asc' },
    });

    const medicationMap = new Map(medications.map((m) => [m.id, m]));

    const doses: MedicationDose[] = administrations.map((a) => {
      const med = medicationMap.get(a.medicationId);
      return {
        id: a.id,
        medicationId: a.medicationId,
        medicationName: med?.name ?? 'Unknown',
        date: a.scheduledDate.toISOString(),
        status: computeStatus(a.status, a.scheduledDate, now),
        notes: a.notes ?? null,
      };
    });

    if (format === 'csv') {
      const header = 'Date,Medication,Status,Notes';
      const rows = doses.map((d) => {
        const dateStr = new Date(d.date).toISOString().split('T')[0];
        const notes = (d.notes ?? '').replace(/"/g, '""');
        return `${dateStr},"${d.medicationName}",${d.status},"${notes}"`;
      });
      const csv = [header, ...rows].join('\n');
      return new NextResponse(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="medication-history-${year}-${String(month + 1).padStart(2, '0')}.csv"`,
        },
      });
    }

    if (format === 'pdf') {
      // Minimal PDF export: return a printable HTML document that clients can
      // convert to PDF, keeping the endpoint dependency-free.
      const rowsHtml = doses
        .map((d) => {
          const dateStr = new Date(d.date).toISOString().split('T')[0];
          return `<tr><td>${dateStr}</td><td>${d.medicationName}</td><td>${d.status}</td><td>${d.notes ?? ''}</td></tr>`;
        })
        .join('');
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Medication History</title></head><body><h1>Medication Administration History</h1><table border="1" cellpadding="4"><thead><tr><th>Date</th><th>Medication</th><th>Status</th><th>Notes</th></tr></thead><tbody>${rowsHtml}</tbody></table></body></html>`;
      return new NextResponse(html, {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Disposition': `attachment; filename="medication-history-${year}-${String(month + 1).padStart(2, '0')}.html"`,
        },
      });
    }

    const summaries: MedicationSummary[] = medications.map((m) => ({
      id: m.id,
      name: m.name,
      dosage: m.dosage ?? null,
      frequency: m.frequency ?? null,
    }));

    return NextResponse.json({
      year,
      month: month + 1,
      medications: summaries,
      doses,
    });
  } catch (error) {
    console.error('Error fetching medication administration history:', error);
    return NextResponse.json(
      { error: 'Failed to fetch medication administration history' },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const petId = params.id;
    const body = await request.json();
    const { medicationId, scheduledDate, status, notes } = body as {
      medicationId?: string;
      scheduledDate?: string;
      status?: string;
      notes?: string;
    };

    if (!medicationId || !scheduledDate || !status) {
      return NextResponse.json(
        { error: 'medicationId, scheduledDate, and status are required' },
        { status: 400 }
      );
    }

    if (status !== 'given' && status !== 'skipped') {
      return NextResponse.json(
        { error: 'status must be either "given" or "skipped"' },
        { status: 400 }
      );
    }

    const medication = await prisma.medication.findFirst({
      where: { id: medicationId, petId },
    });

    if (!medication) {
      return NextResponse.json(
        { error: 'Medication not found for this pet' },
        { status: 404 }
      );
    }

    const scheduled = new Date(scheduledDate);
    if (Number.isNaN(scheduled.getTime())) {
      return NextResponse.json(
        { error: 'Invalid scheduledDate' },
        { status: 400 }
      );
    }

    const administration = await prisma.medicationAdministration.upsert({
      where: {
        medicationId_scheduledDate: {
          medicationId,
          scheduledDate: scheduled,
        },
      },
      update: {
        status,
        notes: notes ?? null,
      },
      create: {
        medicationId,
        scheduledDate: scheduled,
        status,
        notes: notes ?? null,
      },
    });

    return NextResponse.json({
      id: administration.id,
      medicationId: administration.medicationId,
      medicationName: medication.name,
      date: administration.scheduledDate.toISOString(),
      status: computeStatus(administration.status, administration.scheduledDate, new Date()),
      notes: administration.notes ?? null,
    });
  } catch (error) {
    console.error('Error logging medication administration:', error);
    return NextResponse.json(
      { error: 'Failed to log medication administration' },
      { status: 500 }
    );
  }
}
