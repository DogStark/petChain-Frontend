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

export interface MedicalRecordsExportData {
  pet: PetDetails;
  vaccinations: VaccinationRecord[];
  surgeries: SurgeryRecord[];
  allergies: AllergyRecord[];
  medications: MedicationRecord[];
  emergencyContacts: EmergencyContact[];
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
      lines.push(section.columns.map((col) => escapeCsvValue(row[col])).join(','));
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

  const sections = CSV_SECTIONS.map((section) =>
    renderTable(
      section.title,
      section.columns,
      (data[section.key] as Array<Record<string, unknown>>) || []
    )
  ).join('\n');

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
    for (let j = i + 1; j < active.length; j += 1) {
      const a = active[i];
      const b = active[j];
      if (normalizeDuplicateField(a.householdId) !== normalizeDuplicateField(b.householdId)) {
        continue;
      }
      const sameName = normalizeDuplicateField(a.name) === normalizeDuplicateField(b.name);
      const sameBreed = normalizeDuplicateField(a.breed) === normalizeDuplicateField(b.breed);
      const sameDob = normalizeDuplicateField(a.dateOfBirth) === normalizeDuplicateField(b.dateOfBirth);
      if (sameName && sameBreed && sameDob) {
        pairs.push({
          primary: a,
          duplicate: b,
          matchReason: 'Same name, breed, and date of birth within household',
        });
      }
    }
  }

  return pairs;
}

/**
 * Merges two pet records into a canonical record, retaining all medical
 * history from both sources. The duplicate is marked as merged (not deleted)
 * so it remains available for audit.
 */
export function mergeDuplicatePetRecords(
  canonical: MedicalRecordsExportData,
  duplicate: MedicalRecordsExportData,
  mergedAt: string = new Date().toISOString()
): MergedPetRecord {
  const mergedHistory: MedicalRecordsExportData = {
    pet: {
      ...canonical.pet,
      breed: canonical.pet.breed || duplicate.pet.breed,
      dateOfBirth: canonical.pet.dateOfBirth || duplicate.pet.dateOfBirth,
      weight: canonical.pet.weight || duplicate.pet.weight,
      microchipId: canonical.pet.microchipId || duplicate.pet.microchipId,
      ownerName: canonical.pet.ownerName || duplicate.pet.ownerName,
    },
    vaccinations: [...canonical.vaccinations, ...duplicate.vaccinations],
    surgeries: [...canonical.surgeries, ...duplicate.surgeries],
    allergies: [...canonical.allergies, ...duplicate.allergies],
    medications: [...canonical.medications, ...duplicate.medications],
    emergencyContacts: [...canonical.emergencyContacts, ...duplicate.emergencyContacts],
  };

  return {
    canonicalPetId: canonical.pet.id,
    mergedPetId: duplicate.pet.id,
    mergedAt,
    medicalHistory: mergedHistory,
  };
}

/**
 * Builds a side-by-side comparison HTML view for reviewing a flagged
 * duplicate pair before merging.
 */
export function buildDuplicateComparisonHtml(
  primary: MedicalRecordsExportData,
  duplicate: MedicalRecordsExportData
): string {
  const renderSide = (label: string, data: MedicalRecordsExportData) => {
    const pet = data.pet;
    return `<section>
      <h2>${escapeHtml(label)}</h2>
      <table>
        <tbody>
          <tr><th>Name</th><td>${escapeHtml(pet.name)}</td></tr>
          <tr><th>Species</th><td>${escapeHtml(pet.species)}</td></tr>
          <tr><th>Breed</th><td>${escapeHtml(pet.breed)}</td></tr>
          <tr><th>Date of Birth</th><td>${escapeHtml(pet.dateOfBirth)}</td></tr>
          <tr><th>Weight</th><td>${escapeHtml(pet.weight)}</td></tr>
          <tr><th>Microchip ID</th><td>${escapeHtml(pet.microchipId)}</td></tr>
          <tr><th>Owner</th><td>${escapeHtml(pet.ownerName)}</td></tr>
          <tr><th>Vaccinations</th><td>${data.vaccinations.length}</td></tr>
          <tr><th>Surgeries</th><td>${data.surgeries.length}</td></tr>
          <tr><th>Allergies</th><td>${data.allergies.length}</td></tr>
          <tr><th>Medications</th><td>${data.medications.length}</td></tr>
          <tr><th>Emergency Contacts</th><td>${data.emergencyContacts.length}</td></tr>
        </tbody>
      </table>
    </section>`;
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Review Duplicate Pet Profiles</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color: #1f2937; margin: 24px; }
  h1 { font-size: 20px; margin-bottom: 4px; }
  h2 { font-size: 15px; margin-top: 16px; border-bottom: 1px solid #d1d5db; padding-bottom: 4px; }
  .comparison { display: flex; gap: 24px; }
  .comparison > section { flex: 1; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; }
  th, td { border: 1px solid #d1d5db; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #f3f4f6; }
</style>
</head>
<body>
  <h1>Review Duplicate Pet Profiles</h1>
  <div class="comparison">
    ${renderSide('Primary Record', primary)}
    ${renderSide('Duplicate Record', duplicate)}
  </div>
</body>
</html>`;
}
