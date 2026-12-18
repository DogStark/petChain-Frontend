import React, { useCallback, useState } from 'react';

export interface MedicalRecordPet {
  id: string;
  name: string;
  species?: string;
  breed?: string;
  dateOfBirth?: string;
  weight?: string;
  microchipId?: string;
}

export interface VaccinationRecord {
  name: string;
  dateAdministered: string;
  nextDueDate?: string;
  administeredBy?: string;
}

export interface SurgeryRecord {
  procedure: string;
  date: string;
  surgeon?: string;
  notes?: string;
}

export interface AllergyRecord {
  allergen: string;
  reaction?: string;
  severity?: string;
}

export interface MedicationRecord {
  name: string;
  dosage?: string;
  frequency?: string;
  startDate?: string;
  endDate?: string;
}

export interface EmergencyContact {
  name: string;
  relationship?: string;
  phone: string;
  email?: string;
}

export interface MedicalRecordsData {
  pet: MedicalRecordPet;
  vaccinations: VaccinationRecord[];
  surgeries: SurgeryRecord[];
  allergies: AllergyRecord[];
  medications: MedicationRecord[];
  emergencyContacts: EmergencyContact[];
}

export interface MedicalRecordsExportButtonProps {
  data: MedicalRecordsData;
  canExport?: boolean;
  className?: string;
}

const escapeCsvValue = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const toCsv = (headers: string[], rows: unknown[][]): string => {
  const lines = [headers.map(escapeCsvValue).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvValue).join(','));
  }
  return lines.join('\r\n');
};

const escapeHtml = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

const buildCsvSections = (data: MedicalRecordsData): { name: string; csv: string }[] => {
  const { pet, vaccinations, surgeries, allergies, medications, emergencyContacts } = data;

  return [
    {
      name: 'Pet Details',
      csv: toCsv(
        ['Name', 'Species', 'Breed', 'Date of Birth', 'Weight', 'Microchip ID'],
        [[pet.name, pet.species, pet.breed, pet.dateOfBirth, pet.weight, pet.microchipId]],
      ),
    },
    {
      name: 'Vaccinations',
      csv: toCsv(
        ['Vaccine', 'Date Administered', 'Next Due Date', 'Administered By'],
        vaccinations.map((v) => [v.name, v.dateAdministered, v.nextDueDate, v.administeredBy]),
      ),
    },
    {
      name: 'Surgeries',
      csv: toCsv(
        ['Procedure', 'Date', 'Surgeon', 'Notes'],
        surgeries.map((s) => [s.procedure, s.date, s.surgeon, s.notes]),
      ),
    },
    {
      name: 'Allergies',
      csv: toCsv(
        ['Allergen', 'Reaction', 'Severity'],
        allergies.map((a) => [a.allergen, a.reaction, a.severity]),
      ),
    },
    {
      name: 'Medications',
      csv: toCsv(
        ['Medication', 'Dosage', 'Frequency', 'Start Date', 'End Date'],
        medications.map((m) => [m.name, m.dosage, m.frequency, m.startDate, m.endDate]),
      ),
    },
    {
      name: 'Emergency Contacts',
      csv: toCsv(
        ['Name', 'Relationship', 'Phone', 'Email'],
        emergencyContacts.map((c) => [c.name, c.relationship, c.phone, c.email]),
      ),
    },
  ];
};

const buildCsv = (data: MedicalRecordsData): string => {
  const sections = buildCsvSections(data);
  return sections
    .map((section) => `# ${section.name}\r\n${section.csv}`)
    .join('\r\n\r\n');
};

const renderTable = (headers: string[], rows: unknown[][]): string => {
  const head = headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('');
  const body = rows.length
    ? rows
        .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
        .join('')
    : `<tr><td colspan="${headers.length}">No records</td></tr>`;
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
};

const buildPdfHtml = (data: MedicalRecordsData): string => {
  const { pet, vaccinations, surgeries, allergies, medications, emergencyContacts } = data;

  const petDetails = `
    <table>
      <tbody>
        <tr><th>Name</th><td>${escapeHtml(pet.name)}</td></tr>
        <tr><th>Species</th><td>${escapeHtml(pet.species)}</td></tr>
        <tr><th>Breed</th><td>${escapeHtml(pet.breed)}</td></tr>
        <tr><th>Date of Birth</th><td>${escapeHtml(pet.dateOfBirth)}</td></tr>
        <tr><th>Weight</th><td>${escapeHtml(pet.weight)}</td></tr>
        <tr><th>Microchip ID</th><td>${escapeHtml(pet.microchipId)}</td></tr>
      </tbody>
    </table>`;

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Medical Records - ${escapeHtml(pet.name)}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color: #1f2937; margin: 24px; }
  h1 { font-size: 22px; margin-bottom: 4px; }
  h2 { font-size: 16px; margin-top: 24px; border-bottom: 1px solid #d1d5db; padding-bottom: 4px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; }
  th, td { border: 1px solid #d1d5db; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #f3f4f6; }
  @media print { body { margin: 0; } h2 { page-break-after: avoid; } table { page-break-inside: auto; } tr { page-break-inside: avoid; } }
</style>
</head>
<body>
  <h1>Medical Records: ${escapeHtml(pet.name)}</h1>
  <p>Generated ${escapeHtml(new Date().toLocaleString())}</p>

  <h2>Pet Details</h2>
  ${petDetails}

  <h2>Vaccination History</h2>
  ${renderTable(
    ['Vaccine', 'Date Administered', 'Next Due Date', 'Administered By'],
    vaccinations.map((v) => [v.name, v.dateAdministered, v.nextDueDate, v.administeredBy]),
  )}

  <h2>Surgery Records</h2>
  ${renderTable(
    ['Procedure', 'Date', 'Surgeon', 'Notes'],
    surgeries.map((s) => [s.procedure, s.date, s.surgeon, s.notes]),
  )}

  <h2>Allergies</h2>
  ${renderTable(
    ['Allergen', 'Reaction', 'Severity'],
    allergies.map((a) => [a.allergen, a.reaction, a.severity]),
  )}

  <h2>Current Medications</h2>
  ${renderTable(
    ['Medication', 'Dosage', 'Frequency', 'Start Date', 'End Date'],
    medications.map((m) => [m.name, m.dosage, m.frequency, m.startDate, m.endDate]),
  )}

  <h2>Emergency Contacts</h2>
  ${renderTable(
    ['Name', 'Relationship', 'Phone', 'Email'],
    emergencyContacts.map((c) => [c.name, c.relationship, c.phone, c.email]),
  )}
</body>
</html>`;
};

const triggerDownload = (blob: Blob, filename: string): void => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const sanitizeFilename = (name: string): string =>
  name.replace(/[^a-z0-9-_]+/gi, '_').replace(/^_+|_+$/g, '') || 'pet';

const MedicalRecordsExportButton: React.FC<MedicalRecordsExportButtonProps> = ({
  data,
  canExport = true,
  className,
}) => {
  const [isExporting, setIsExporting] = useState(false);

  const handleExportCsv = useCallback(() => {
    if (!canExport) return;
    setIsExporting(true);
    try {
      const csv = buildCsv(data);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      triggerDownload(blob, `${sanitizeFilename(data.pet.name)}-medical-records.csv`);
    } finally {
      setIsExporting(false);
    }
  }, [canExport, data]);

  const handleExportPdf = useCallback(() => {
    if (!canExport) return;
    setIsExporting(true);
    try {
      const html = buildPdfHtml(data);
      const printWindow = window.open('', '_blank', 'noopener,noreferrer');
      if (printWindow) {
        printWindow.document.open();
        printWindow.document.write(html);
        printWindow.document.close();
        printWindow.focus();
        printWindow.print();
      } else {
        const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
        triggerDownload(blob, `${sanitizeFilename(data.pet.name)}-medical-records.html`);
      }
    } finally {
      setIsExporting(false);
    }
  }, [canExport, data]);

  if (!canExport) {
    return null;
  }

  return (
    <div className={className} style={{ display: 'inline-flex', gap: '8px' }}>
      <button
        type="button"
        onClick={handleExportPdf}
        disabled={isExporting}
        aria-label="Export medical records as PDF"
      >
        Export PDF
      </button>
      <button
        type="button"
        onClick={handleExportCsv}
        disabled={isExporting}
        aria-label="Export medical records as CSV"
      >
        Export CSV
      </button>
    </div>
  );
};

export default MedicalRecordsExportButton;
