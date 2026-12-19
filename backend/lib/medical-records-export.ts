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
  batchNumber?: string;
  nextDueDate?: string;
  administeredBy?: string;
  notes?: string;
  encrypted?: boolean;
}

export interface SurgeryRecord {
  procedure: string;
  date: string;
  surgeon?: string;
  clinic?: string;
  notes?: string;
  encrypted?: boolean;
}

export interface AllergyRecord {
  allergen: string;
  reaction?: string;
  severity?: string;
  diagnosedDate?: string;
  encrypted?: boolean;
}

export interface MedicationRecord {
  name: string;
  dosage?: string;
  frequency?: string;
  startDate?: string;
  endDate?: string;
  prescribedBy?: string;
  encrypted?: boolean;
}

export interface LabResultRecord {
  testName: string;
  result: string;
  referenceRange?: string;
  date?: string;
  notes?: string;
}

export type MedicationDoseStatus = 'given' | 'skipped' | 'due' | 'overdue';

export interface MedicationAdministrationRecord {
  medicationName: string;
  date: string;
  status: MedicationDoseStatus;
  dosage?: string;
  notes?: string;
}

export interface EmergencyContact {
  name: string;
  relationship?: string;
  phone: string;
  email?: string;
}

  documents?: PetDocumentRecord[];
  postVisitInstructions?: PostVisitInstructionRecord[];
  clinicalNotes?: ClinicalNoteRecord[];
}

export interface MedicalRecordsExportData {
  pet: PetDetails;
  vaccinations: VaccinationRecord[];
  surgeries: SurgeryRecord[];
  allergies: AllergyRecord[];
  medications: MedicationRecord[];
  medicationAdministrations?: MedicationAdministrationRecord[];
  labResults?: LabResultRecord[];
  emergencyContacts: EmergencyContact[];
  documents?: PetDocumentRecord[];
  postVisitInstructions?: PostVisitInstructionRecord[];
  clinicalNotes?: ClinicalNoteRecord[];
}

export type ExportFormat = 'pdf' | 'csv';

const REVIEW_STATUS_LABELS: Record<ClinicalNoteReviewStatus, string> = {
  draft: 'Draft',
  under_review: 'Under Review',
  approved: 'Approved',
  changes_requested: 'Changes Requested',
};

function formatReviewStatus(status?: ClinicalNoteReviewStatus): string {
  if (!status) return REVIEW_STATUS_LABELS.draft;
  return REVIEW_STATUS_LABELS[status] || status;
}

const CSV_SECTIONS: Array<{
  key: keyof Omit<MedicalRecordsExportData, 'pet'>;
  title: string;
  columns: string[];
}> = [
  {
    key: 'vaccinations',
    title: 'Vaccinations',
    columns: ['name', 'dateAdministered', 'batchNumber', 'nextDueDate', 'administeredBy', 'notes'],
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
    key: 'medicationAdministrations',
    title: 'Medication Administration History',
    columns: ['medicationName', 'date', 'status', 'dosage', 'notes'],
  },
  {
    key: 'labResults',
    title: 'Lab Results',
    columns: ['testName', 'result', 'referenceRange', 'date', 'notes'],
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
  {
    key: 'postVisitInstructions',
    title: 'Post-Visit Instructions',
    columns: ['visitDate', 'templateName', 'instructions', 'acknowledgedAt', 'acknowledgedBy'],
  },
];

const ENCRYPTED_PLACEHOLDER = '[Encrypted note - decryption key required]';

/**
 * Required fields per medical record type. Records missing any of these
 * fields are flagged for the data-quality review queue.
 */
export const REQUIRED_RECORD_FIELDS: Record<string, string[]> = {
  vaccination: ['name', 'dateAdministered', 'batchNumber'],
  labResult: ['testName', 'result', 'referenceRange'],
  surgery: ['procedure', 'date'],
  allergy: ['allergen'],
  medication: ['name', 'dosage'],
};

export type MedicalRecordType = keyof typeof REQUIRED_RECORD_FIELDS;

export interface DataQualityFlag {
  recordType: MedicalRecordType;
  recordId?: string;
  petId?: string;
  missingFields: string[];
}

function isMissing(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
}

/**
 * Returns the list of required fields that are missing from a record.
 * An empty array means the record is complete.
 */
export function getMissingRequiredFields(
  recordType: MedicalRecordType,
  record: Record<string, unknown>
): string[] {
  const required = REQUIRED_RECORD_FIELDS[recordType] || [];
  return required.filter((field) => isMissing(record[field]));
}

/**
 * Flags a record for the data-quality queue when required fields are missing.
 * Returns null when the record is complete.
 */
export function flagIncompleteRecord(
  recordType: MedicalRecordType,
  record: Record<string, unknown>,
  meta: { recordId?: string; petId?: string } = {}
): DataQualityFlag | null {
  const missingFields = getMissingRequiredFields(recordType, record);
  if (missingFields.length === 0) return null;
  return {
    recordType,
    recordId: meta.recordId,
    petId: meta.petId,
    missingFields,
  };
}

/**
 * Scans a full medical-records payload and returns data-quality flags for
 * every incomplete record, suitable for populating the review queue.
 */
export function collectDataQualityFlags(data: MedicalRecordsExportData): DataQualityFlag[] {
  const flags: DataQualityFlag[] = [];
  const scan = (recordType: MedicalRecordType, rows: Array<Record<string, unknown>> | undefined) => {
    for (const row of rows || []) {
      const flag = flagIncompleteRecord(recordType, row, { petId: data.pet.id });
      if (flag) flags.push(flag);
    }
  };
  scan('vaccination', data.vaccinations as unknown as Array<Record<string, unknown>>);
  scan('labResult', data.labResults as unknown as Array<Record<string, unknown>>);
  scan('surgery', data.surgeries as unknown as Array<Record<string, unknown>>);
  scan('allergy', data.allergies as unknown as Array<Record<string, unknown>>);
  scan('medication', data.medications as unknown as Array<Record<string, unknown>>);
  return flags;
}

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
 * Encrypted notes are stored as ciphertext and must never be rendered in
 * plaintext exports. Replace their content with a placeholder so the export
 * does not leak sensitive data or expose raw ciphertext.
 */
function redactEncryptedRow(row: Record<string, unknown>): Record<string, unknown> {
  if (!row.encrypted) return row;
  const redacted: Record<string, unknown> = { ...row };
  if ('notes' in redacted) redacted.notes = ENCRYPTED_PLACEHOLDER;
  if ('reaction' in redacted) redacted.reaction = ENCRYPTED_PLACEHOLDER;
  return redacted;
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
      const safeRow = redactEncryptedRow(row);
      const normalized: Record<string, unknown> = { ...safeRow };
      if (section.key === 'documents' && Array.isArray(row.labels)) {
        normalized.labels = (row.labels as string[]).join('; ');
      }
      lines.push(section.columns.map((col) => escapeCsvValue(normalized[col])).join(','));
    }
  }

  if (data.clinicalNotes && data.clinicalNotes.length) {
    lines.push('');
    lines.push('Clinical Notes');
    lines.push('title,authorName,createdAt,reviewStatus,reviewerName,reviewComments,reviewedAt,content');
    for (const note of data.clinicalNotes) {
      lines.push(
        [
          note.title,
          note.authorName,
          note.createdAt,
          formatReviewStatus(note.review?.status),
          note.review?.reviewerName,
          note.review?.comments,
          note.review?.reviewedAt,
          note.content,
        ]
          .map((value) => escapeCsvValue(value))
          .join(',')
      );
    }
  }

  return lines.join('\r\n');
}

/**
 * Builds a printable HTML document suitable for PDF generation/printing.
 * Includes pet details, vaccination history, surgery records, allergies,
 * current medications, medication administration history, and emergency contacts.
 */
export function buildMedicalRecordsHtml(data: MedicalRecordsExportData): string {
  const renderTable = (title: string, columns: string[], rows: Array<Record<string, unknown>>) => {
    const header = columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('');
    const body = rows.length
      ? rows
          .map((row) => {
            const safeRow = redactEncryptedRow(row);
            return `<tr>${columns.map((c) => `<td>${escapeHtml(safeRow[c])}</td>`).join('')}</tr>`;
          })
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

  const clinicalNotesSection = data.clinicalNotes && data.clinicalNotes.length
    ? renderTable(
        'Clinical Notes',
        ['title', 'authorName', 'createdAt', 'reviewStatus', 'reviewerName', 'reviewComments', 'reviewedAt', 'content'],
        data.clinicalNotes.map((note) => ({
          title: note.title,
          authorName: note.authorName,
          createdAt: note.createdAt,
          reviewStatus: formatReviewStatus(note.review?.status),
          reviewerName: note.review?.reviewerName,
          reviewComments: note.review?.comments,
          reviewedAt: note.review?.reviewedAt,
          content: note.content,
        }))
      )
    : '';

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
  ${clinicalNotesSection}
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
  species: s

/* … truncated 1001 chars — edit only what you need near the top … */
