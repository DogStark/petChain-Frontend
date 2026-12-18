import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

type ExportFormat = 'pdf' | 'csv';

function escapeCsv(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return '""' + str.replace(/"/g, '""') + '""';
  }
  return str;
}

function toCsvSection(title: string, headers: string[], rows: unknown[][]): string {
  const lines: string[] = [];
  lines.push('#' + title);
  lines.push(headers.map(escapeCsv).join(','));
  for (const row of rows) {
    lines.push(row.map(escapeCsv).join(','));
  }
  lines.push('');
  return lines.join('\r\n');
}

function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDate(value: unknown): string {
  if (!value) return '';
  const d = new Date(value as string | Date);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toISOString().slice(0, 10);
}

function formatDateTime(value: unknown): string {
  if (!value) return '';
  const d = new Date(value as string | Date);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toISOString().replace('T', ' ').slice(0, 16);
}

function buildCsv(data: {
  pet: any;
  vaccinations: any[];
  surgeries: any[];
  allergies: any[];
  medications: any[];
  emergencyContacts: any[];
  postVisitInstructions?: any[];
}): string {
  const sections: string[] = [];

  sections.push(
    toCsvSection(
      'Pet Details',
      ['Name', 'Species', 'Breed', 'Date of Birth', 'Sex', 'Microchip', 'Weight'],
      [[
        data.pet.name,
        data.pet.species,
        data.pet.breed,
        formatDate(data.pet.dateOfBirth),
        data.pet.sex,
        data.pet.microchipNumber,
        data.pet.weight,
      ]],
    ),
  );

  sections.push(
    toCsvSection(
      'Vaccinations',
      ['Vaccine', 'Date Administered', 'Next Due', 'Veterinarian', 'Notes'],
      data.vaccinations.map((v) => [
        v.name ?? v.vaccineName,
        formatDate(v.dateAdministered ?? v.administeredAt),
        formatDate(v.nextDueDate ?? v.nextDue),
        v.veterinarian ?? v.administeredBy,
        v.notes,
      ]),
    ),
  );

  sections.push(
    toCsvSection(
      'Surgeries',
      ['Procedure', 'Date', 'Veterinarian', 'Notes'],
      data.surgeries.map((s) => [
        s.name ?? s.procedure,
        formatDate(s.date ?? s.performedAt),
        s.veterinarian ?? s.surgeon,
        s.notes,
      ]),
    ),
  );

  sections.push(
    toCsvSection(
      'Allergies',
      ['Allergen', 'Severity', 'Reaction', 'Notes'],
      data.allergies.map((a) => [
        a.allergen ?? a.name,
        a.severity,
        a.reaction,
        a.notes,
      ]),
    ),
  );

  sections.push(
    toCsvSection(
      'Current Medications',
      ['Medication', 'Dosage', 'Frequency', 'Start Date', 'Notes'],
      data.medications.map((m) => [
        m.name ?? m.medicationName,
        m.dosage,
        m.frequency,
        formatDate(m.startDate),
        m.notes,
      ]),
    ),
  );

  sections.push(
    toCsvSection(
      'Emergency Contacts',
      ['Name', 'Relationship', 'Phone', 'Email'],
      data.emergencyContacts.map((c) => [
        c.name,
        c.relationship,
        c.phone,
        c.email,
      ]),
    ),
  );

  sections.push(
    toCsvSection(
      'Post-Visit Instructions',
      ['Visit Date', 'Instructions', 'Acknowledged At'],
      (data.postVisitInstructions ?? []).map((i) => [
        formatDate(i.visitDate ?? i.createdAt),
        i.instructions ?? i.content,
        formatDateTime(i.acknowledgedAt),
      ]),
    ),
  );

  return sections.join('\r\n');
}

function buildPdfHtml(data: {
  pet: any;
  vaccinations: any[];
  surgeries: any[];
  allergies: any[];
  medications: any[];
  emergencyContacts: any[];
  postVisitInstructions?: any[];
}): string {
  const table = (headers: string[], rows: unknown[][]) => {
    if (!rows.length) return '<p class="empty">None recorded.</p>';
    return (
      '<table><thead><tr>' +
      headers.map((h) => '<th>' + escapeHtml(h) + '</th>').join('') +
      '</tr></thead><tbody>' +
      rows
        .map(
          (row) =>
            '<tr>' + row.map((cell) => '<td>' + escapeHtml(cell) + '</td>').join('') + '</tr>',
        )
        .join('') +
      '</tbody></table>'
    );
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Medical Records - ${escapeHtml(data.pet.name)}</title>
<style>
  @page { margin: 16mm; }
  body { font-family: Arial, Helvetica, sans-serif; color: #1f2937; font-size: 12px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  h2 { font-size: 14px; margin: 20px 0 6px; border-bottom: 1px solid #d1d5db; padding-bottom: 2px; }
  .meta { color: #6b7280; margin-bottom: 12px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
  th, td { border: 1px solid #d1d5db; padding: 4px 6px; text-align: left; vertical-align: top; }
  th { background: #f3f4f6; }
  .empty { color: #6b7280; font-style: italic; }
  .details { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 16px; }
  .details div { padding: 2px 0; }
  .label { font-weight: bold; }
</style>
</head>
<body>
  <h1>Medical Records: ${escapeHtml(data.pet.name)}</h1>
  <div class="meta">Generated ${escapeHtml(new Date().toISOString().slice(0, 10))}</div>

  <h2>Pet Details</h2>
  <div class="details">
    <div><span class="label">Name:</span> ${escapeHtml(data.pet.name)}</div>
    <div><span class="label">Species:</span> ${escapeHtml(data.pet.species)}</div>
    <div><span class="label">Breed:</span> ${escapeHtml(data.pet.breed)}</div>
    <div><span class="label">Date of Birth:</span> ${escapeHtml(formatDate(data.pet.dateOfBirth))}</div>
    <div><span class="label">Sex:</span> ${escapeHtml(data.pet.sex)}</div>
    <div><span class="label">Microchip:</span> ${escapeHtml(data.pet.microchipNumber)}</div>
    <div><span class="label">Weight:</span> ${escapeHtml(data.pet.weight)}</div>
  </div>

  <h2>Vaccination History</h2>
  ${table(
    ['Vaccine', 'Date Administered', 'Next Due', 'Veterinarian', 'Notes'],
    data.vaccinations.map((v) => [
      v.name ?? v.vaccineName,
      formatDate(v.dateAdministered ?? v.administeredAt),
      formatDate(v.nextDueDate ?? v.nextDue),
      v.veterinarian ?? v.administeredBy,
      v.notes,
    ]),
  )}

  <h2>Surgery Records</h2>
  ${table(
    ['Procedure', 'Date', 'Veterinarian', 'Notes'],
    data.surgeries.map((s) => [
      s.name ?? s.procedure,
      formatDate(s.date ?? s.performedAt),
      s.veterinarian ?? s.surgeon,
      s.notes,
    ]),
  )}

  <h2>Allergies</h2>
  ${table(
    ['Allergen', 'Severity', 'Reaction', 'Notes'],
    data.allergies.map((a) => [a.allergen ?? a.name, a.severity, a.reaction, a.notes]),
  )}

  <h2>Current Medications</h2>
  ${table(
    ['Medication', 'Dosage', 'Frequency', 'Start Date', 'Notes'],
    data.medications.map((m) => [
      m.name ?? m.medicationName,
      m.dosage,
      m.frequency,
      formatDate(m.startDate),
      m.notes,
    ]),
  )}

  <h2>Emergency Contacts</h2>
  ${table(
    ['Name', 'Relationship', 'Phone', 'Email'],
    data.emergencyContacts.map((c) => [c.name, c.relationship, c.phone, c.email]),
  )}

  <h2>Post-Visit Instructions</h2>
  ${table(
    ['Visit Date', 'Instructions', 'Acknowledged At'],
    (data.postVisitInstructions ?? []).map((i) => [
      formatDate(i.visitDate ?? i.createdAt),
      i.instructions ?? i.content,
      formatDateTime(i.acknowledgedAt),
    ]),
  )}
</body>
</html>`;
}

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const format = (request.nextUrl.searchParams.get('format') ?? 'pdf').toLowerCase();
    if (format !== 'pdf' && format !== 'csv') {
      return NextResponse.json(
        { error: 'Unsupported format. Use "pdf" or "csv".' },
        { status: 400 },
      );
    }

    const pet = await prisma.pet.findUnique({
      where: { id: params.id },
      include: {
        owner: true,
        vaccinations: true,
        surgeries: true,
        allergies: true,
        medications: true,
        emergencyContacts: true,
        postVisitInstructions: true,
      },
    });

    if (!pet) {
      return NextResponse.json({ error: 'Pet not found' }, { status: 404 });
    }

    const userId = session.user.id;
    const role = (session.user as { role?: string }).role;
    const isOwner = pet.ownerId === userId;
    const isVet = role === 'VET' || role === 'ADMIN';

    if (!isOwner && !isVet) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const data = {
      pet,
      vaccinations: pet.vaccinations ?? [],
      surgeries: pet.surgeries ?? [],
      allergies: pet.allergies ?? [],
      medications: pet.medications ?? [],
      emergencyContacts: pet.emergencyContacts ?? [],
      postVisitInstructions: pet.postVisitInstructions ?? [],
    };

    const filenameBase = `medical-records-${pet.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;

    if (format === 'csv') {
      const csv = buildCsv(data);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filenameBase}.csv"`,
        },
      });
    }

    const html = buildPdfHtml(data);
    return new NextResponse(html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Disposition': `inline; filename="${filenameBase}.html"`,
      },
    });
  } catch (error) {
    console.error('Error exporting medical records:', error);
    return NextResponse.json({ error: 'Failed to export medical records' }, { status: 500 });
  }
}
