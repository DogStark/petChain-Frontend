import { Response } from 'express';

export interface PetDetails {
  id: string;
  name: string;
  species: string;
  breed?: string;
  dateOfBirth?: string;
  weight?: string;
  microchipId?: string;
  ownerName?: string;
}

export interface VaccinationRecord {
  name: string;
  dateAdministered: string;
  nextDueDate?: string;
  administeredBy?: string;
  notes?: string;
}

export interface SurgeryRecord {
  procedure: string;
  date: string;
  surgeon?: string;
  clinic?: string;
  notes?: string;
}

export interface AllergyRecord {
  allergen: string;
  reaction?: string;
  severity?: string;
  diagnosedDate?: string;
}

export interface MedicationRecord {
  name: string;
  dosage?: string;
  frequency?: string;
  startDate?: string;
  endDate?: string;
  prescribedBy?: string;
}

export interface EmergencyContact {
  name: string;
  relationship?: string;
  phone: string;
  email?: string;
}

export const DOCUMENT_CATEGORIES = [
  'Insurance',
  'Adoption',
  'X-Ray',
  'Lab Report',
  'Prescription',
  'Other',
] as const;

export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

export interface PetDocumentRecord {
  id: string;
  name: string;
  category?: DocumentCategory;
  labels?: string[];
  uploadedAt?: string;
  url?: string;
}

export interface MedicalRecordsExportData {
  pet: PetDetails;
  vaccinations: VaccinationRecord[];
  surgeries: SurgeryRecord[];
  allergies: AllergyRecord[];
  medications: MedicationRecord[];
  emergencyContacts: EmergencyContact[];
  documents?: PetDocumentRecord[];
}

export type ExportFormat = 'pdf' | 'csv';

const CSV_SECTIONS: Array<{
  key: keyof Omit<MedicalRecordsExportData, 'pet'>;
  title: string;
  columns: string[];
}> = [
  {
    key: 'vaccinations',
    title: 'Vaccinations',
    columns: ['name', 'dateAdministered', 'nextDueDate', 'administeredBy', 'notes'],
  },
  {
    key: 'surgeries',
    title: 'Surgeries',
    columns: ['procedure', 'date', 'surgeon', 'clinic', 'notes'],
  },
  {
    key: 'allergies',
    title: 'Allergies',
    columns: ['allergen', 'reaction', 'severity', 'diagnosedDate'],
  },
  {
    key: 'medications',
    title: 'Medications',
    columns: ['name', 'dosage', 'frequency', 'startDate', 'endDate', 'prescribedBy'],
  },
  {
    key: 'emergencyContacts',
    title: 'Emergency Contacts',
    columns: ['name', 'relationship', 'phone', 'email'],
  },
  {
    key: 'documents',
    title: 'Documents',
    columns: ['name', 'category', 'labels', 'uploadedAt'],
  },
];

function escapeCsvValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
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

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-z0-9-_]+/gi, '_').replace(/^_+|_+$/g, '') || 'pet';
}

/**
 * Builds a CSV document where each record type is emitted as its own
 * section ("sheet") separated by a blank line and a section header.
 */
export function buildMedicalRecordsCsv(data: MedicalRecordsExportData): string {
  const lines: string[] = [];

  lines.push('Pet Details');
  lines.push('Field,Value');
  const petFields: Array<[string, unknown]> = [
    ['Name', data.pet.name],
    ['Species', data.pet.species],
    ['Breed', data.pet.breed],
    ['Date of Birth', data.pet.dateOfBirth],
    ['Weight', data.pet.weight],
    ['Microchip ID', data.pet.microchipId],
    ['Owner', data.pet.ownerName],
  ];
  for (const [label, value] of petFields) {
    lines.push(`${escapeCsvValue(label)},${escapeCsvValue(value)}`);
  }

  for (const section of CSV_SECTIONS) {
    lines.push('');
    lines.push(section.title);
    lines.push(section.columns.join(','));
    const rows = (data[section.key] as Array<Record<string, unknown>>) || [];
    for (const row of rows) {
      const normalized: Record<string, unknown> = { ...row };
      if (section.key === 'documents' && Array.isArray(row.labels)) {
        normalized.labels = (row.labels as string[]).join('; ');
      }
      lines.push(section.columns.map((col) => escapeCsvValue(normalized[col])).join(','));
    }
  }

  return lines.join('\r\n');
}

/**
 * Builds a printable HTML document suitable for PDF generation/printing.
 * Includes pet details, vaccination history, surgery records, allergies,
 * current medications, and emergency contacts.
 */
export function buildMedicalRecordsHtml(data: MedicalRecordsExportData): string {
  const renderTable = (title: string, columns: string[], rows: Array<Record<string, unknown>>) => {
    const header = columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('');
    const body = rows.length
      ? rows
          .map(
            (row) =>
              `<tr>${columns.map((c) => `<td>${escapeHtml(row[c])}</td>`).join('')}</tr>`
          )
          .join('')
      : `<tr><td colspan="${columns.length}">No records</td></tr>`;
    return `<section><h2>${escapeHtml(title)}</h2><table><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table></section>`;
  };

  const pet = data.pet;
  const petDetails = `
    <section>
      <h2>Pet Details</h2>
      <table>
        <tbody>
          <tr><th>Name</th><td>${escapeHtml(pet.name)}</td></tr>
          <tr><th>Species</th><td>${escapeHtml(pet.species)}</td></tr>
          <tr><th>Breed</th><td>${escapeHtml(pet.breed)}</td></tr>
          <tr><th>Date of Birth</th><td>${escapeHtml(pet.dateOfBirth)}</td></tr>
          <tr><th>Weight</th><td>${escapeHtml(pet.weight)}</td></tr>
          <tr><th>Microchip ID</th><td>${escapeHtml(pet.microchipId)}</td></tr>
          <tr><th>Owner</th><td>${escapeHtml(pet.ownerName)}</td></tr>
        </tbody>
      </table>
    </section>`;

  const sections = CSV_SECTIONS.map((section) => {
    const rows = ((data[section.key] as Array<Record<string, unknown>>) || []).map((row) => {
      if (section.key === 'documents' && Array.isArray(row.labels)) {
        return { ...row, labels: (row.labels as string[]).join(', ') };
      }
      return row;
    });
    return renderTable(section.title, section.columns, rows);
  }).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Medical Records - ${escapeHtml(pet.name)}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color: #1f2937; margin: 24px; }
  h1 { font-size: 20px; margin-bottom: 4px; }
  h2 { font-size: 15px; margin-top: 24px; border-bottom: 1px solid #d1d5db; padding-bottom: 4px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; }
  th, td { border: 1px solid #d1d5db; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #f3f4f6; }
  @media print { body { margin: 0; } section { page-break-inside: avoid; } }
</style>
</head>
<body>
  <h1>Medical Records: ${escapeHtml(pet.name)}</h1>
  ${petDetails}
  ${sections}
</body>
</html>`;
}

/**
 * Sends the medical records export as a downloadable response.
 */
export function sendMedicalRecordsExport(
  res: Response,
  data: MedicalRecordsExportData,
  format: ExportFormat
): void {
  const base = sanitizeFilename(data.pet.name);
  if (format === 'csv') {
    const csv = buildMedicalRecordsCsv(data);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${base}-medical-records.csv"`);
    res.send(csv);
    return;
  }

  const html = buildMedicalRecordsHtml(data);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Disposition', `inline; filename="${base}-medical-records.html"`);
  res.send(html);
}

export interface DuplicatePetCandidate {
  id: string;
  name: string;
  species: string;
  breed?: string;
  dateOfBirth?: string;
  householdId?: string;
  mergedIntoPetId?: string | null;
}

export interface DuplicatePetPair {
  primary: DuplicatePetCandidate;
  duplicate: DuplicatePetCandidate;
  matchReason: string;
}

export interface MergedPetRecord {
  canonicalPetId: string;
  mergedPetId: string;
  mergedAt: string;
  medicalHistory: MedicalRecordsExportData;
}

function normalizeDuplicateField(value?: string | null): string {
  return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Flags likely duplicate pet profiles within the same household when name,
 * breed, and date of birth match. Already-merged records are ignored.
 */
export function findDuplicatePetPairs(pets: DuplicatePetCandidate[]): DuplicatePetPair[] {
  const active = pets.filter((pet) => !pet.mergedIntoPetId);
  const pairs: DuplicatePetPair[] = [];

  for (let i = 0; i < active.length; i += 1) {
    f

/* … truncated 4322 chars — edit only what you need near the top … */
