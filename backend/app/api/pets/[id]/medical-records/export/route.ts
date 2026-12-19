import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

type ExportFormat = 'pdf' | 'csv';

function escapeCsv(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return '"' + str.replace(/"/g, '""') + '"';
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

/**
 * Encrypted medical notes are stored as ciphertext and must never be
 * exported in plaintext. Only the owner can decrypt them client-side.
 */
function redactEncryptedNotes(notes: unknown, encrypted: unknown): unknown {
  if (encrypted) return '[Encrypted note - decrypt on owner device]';
  return notes;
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
        redactEncryptedNotes(v.notes, v.encrypted),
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
        redactEncryptedNotes(s.notes, s.encrypted),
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
        redactEncryptedNotes(a.notes, a.encrypted),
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
        redactEncryptedNotes(m.notes, m.encrypted),
      ]),
    ),
  );

  sections.push(
    toCsvSection(
      'Medication Administration History',
      ['Medication', 'Date', 'Status', 'Dosage', 'Notes'],
      data.medications.flatMap((m) =>
        (m.administrations ?? []).map((a: any) => [
          m.name ?? m.medicationName,
          formatDate(a.administeredAt ?? a.date),
          a.status,
          a.dosage ?? m.dosage,
          a.notes,
        ]),
      ),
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
      redactEncryptedNotes(v.notes, v.encrypted),
    ]),
  )}

  <h2>Surgery Records</h2>
  ${table(
    ['Procedure', 'Date', 'Veterinarian', 'Notes'],
    data.surgeries.map((s) => [
      s.name ?? s.procedure,
      formatDate(s.date ?? s.performedAt),
      s.veterinarian ?? s.surgeon,
      redactEncryptedNotes(s.notes, s.encrypted),
    ]),
  )}

  <h2>Allergies</h2>
  ${table(
    ['Allergen', 'Severity', 'Reaction', 'Notes'],
    data.allergies.map((a) => [
      a.allergen ?? a.name,
      a.severity,
      a.reaction,
      redactEncryptedNotes(a.notes, a.encrypted),
    ]),
  )}

  <h2>Current Medications</h2>
  ${table(
    ['Medication', 'Dosage', 'Frequency', 'Start Date', 'Notes'],
    data.medications.map((m) => [
      m.name ?? m.medicationName,
      m.dosage,
      m.frequency,
      formatDate(m.startDate),
      redactEncryptedNotes(m.notes, m.encrypted),
    ]),
  )}

  <h2>Medication Administration History</h2>
  ${table(
    ['Medication', 'Date', 'Status', 'Dosage', 'Notes'],
    data.medications.flatMap((m) =>
      (m.administrations ?? []).map((a: any) => [
        m.name ?? m.medicationName,
        formatDate(a.administeredAt ?? a.date),
        a.status,
        a.dosage ?? m.dosage,
        a.notes,
      ]),
    ),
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

/**
 * Data-quality rules for medical records (#1501).
 * Each rule returns the list of human-readable missing field labels for a record.
 */
function missingVaccinationFields(v: any): string[] {
  const missing: string[] = [];
  if (!v.batchNumber && !v.lotNumber) missing.push('Batch number');
  if (!v.dateAdministered && !v.administeredAt) missing.push('Date administered');
  if (!v.veterinarian && !v.administeredBy) missing.push('Veterinarian');
  return missing;
}

function missingLabResultFields(l: any): string[] {
  const missing: string[] = [];
  if (!l.referenceRange) missing.push('Reference range');
  if (!l.resultValue && !l.value) missing.push('Result value');
  if (!l.collectedAt && !l.date) missing.push('Collection date');
  return missing;
}

function missingSurgeryFields(s: any): string[] {
  const missing: string[] = [];
  if (!s.date && !s.performedAt) missing.push('Date');
  if (!s.veterinarian && !s.surgeon) missing.push('Veterinarian');
  return missing;
}

function missingMedicationFields(m: any): string[] {
  const missing: string[] = [];
  if (!m.dosage) missing.push('Dosage');
  if (!m.frequency) missing.push('Frequency');
  if (!m.startDate) missing.push('Start date');
  return missing;
}

function missingAllergyFields(a: any): string[] {
  const missing: string[] = [];
  if (!a.severity) missing.push('Severity');
  if (!a.reaction) missing.push('Reaction');
  return missing;
}

/**
 * Build the data-quality queue for a pet's medical records.
 * Returns one entry per incomplete record with the missing fields and an edit link.
 */
function buildDataQualityQueue(pet: any): Array<{
  recordType: string;
  recordId: string;
  label: string;
  missingFields: string[];
  editUrl: string;
}> {
  const queue: Array<{
    recordType: string;
    recordId: string;
    label: string;
    missingFields: string[];
    editUrl: string;
  }> = [];

  for (const v of pet.vaccinations ?? []) {
    const missing = missingVaccinationFields(v);
    if (missing.length) {
      queue.push({
        recordType: 'vaccination',
        recordId: v.id,
        label: v.name ?? v.vaccineName ?? 'Vaccination',
        missingFields: missing,
        editUrl: `/pets/${pet.id}/medical-records/vaccinations/${v.id}/edit`,
      });
    }
  }

  for (const l of pet.labResults ?? []) {
    const missing = missingLabResultFields(l);
    if (missing.length) {
      queue.push({
        recordType: 'labResult',
        recordId: l.id,
        label: l.testName ?? l.name ?? 'Lab result',
        missingFields: missing,
        editUrl: `/pets/${pet.id}/medical-records/lab-results/${l.id}/edit`,
      });
    }
  }

  for (const s of pet.surgeries ?? []) {
    const missing = missingSurgeryFields(s);
    if (missing.length) {
      queue.push({
        recordType: 'surgery',
        recordId: s.id,
        label: s.name ?? s.procedure ?? 'Surgery',
        missingFields: missing,
        editUrl: `/pets/${pet.id}/medical-records/surgeries/${s.id}/edit`,
      });
    }
  }

  for (const m of pet.medications ?? []) {
    const missing = missingMedicationFields(m);
    if (missing.length) {
      queue.push({
        recordType: 'medication',
        recordId: m.id,
        label: m.name ?? m.medicationName ?? 'Medication',
        missingFields: missing,
        editUrl: `/pets/${pet.id}/medical-records/medications/${m.id}/edit`,
      });
    }
  }

  for (const a of pet.allergies ?? []) {
    const missing = missingAllergyFields(a);
    if (missing.length) {
      queue.push({
        recordType: 'allergy',
        recordId: a.id,
        label: a.allergen ?? a.name ?? 'Allergy',
        missingFields: missing,
        editUrl: `/pets/${pet.id}/medical-records/allergies/${a.id}/edit`,
      });
    }
  }

  return queue;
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
        medications: { include: { administrations: true } },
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
    const isStaff = role === 'ADMIN' || role === 'VET' || role === 'VETERINARIAN';

    if (!isOwner && !isStaff) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Data-quality queue (#1501): surface incomplete records for review.
    const dataQualityQueue = buildDataQualityQueue(pet);
    if (request.nextUrl.searchParams.get('includeDataQuality') === 'true') {
      return NextResponse.json({ dataQualityQueue });
    }

    const payload = {
      pet,
      vaccinations: pet.vaccinations ?? [],
      surgeries: pet.surgeries ?? [],
      allergies: pet.allergies ?? [],
      medications: pet.medications ?? [],
      emergencyContacts: pet.emergencyContacts ?? [],
      postVisitInstructions: pet.postVisitInstructions ?? [],
    };

    const safeName = String(pet.name ?? 'pet').replace(/[^a-zA-Z0-9_-]/g, '_');
    const filenameBase = `medical-records-${String(pet.name ?? 'pet').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;

    if (format === 'csv') {
      const csv = buildCsv(payload);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filenameBase}.csv"`,
        },
      });
    }

    const html = buildPdfHtml(payload);
    return new NextResponse(html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filenameBase}.html"`,
      },
    });
  } catch (error) {
    console.error('Error exporting medical records:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
