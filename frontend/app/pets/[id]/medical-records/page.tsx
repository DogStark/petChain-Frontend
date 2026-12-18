'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';

interface PetDetails {
  id: string;
  name: string;
  species: string;
  breed?: string;
  dateOfBirth?: string;
  weight?: string;
  microchipId?: string;
}

interface VaccinationRecord {
  id: string;
  name: string;
  dateAdministered: string;
  nextDueDate?: string;
  administeredBy?: string;
}

interface SurgeryRecord {
  id: string;
  procedure: string;
  date: string;
  surgeon?: string;
  notes?: string;
}

interface AllergyRecord {
  id: string;
  allergen: string;
  reaction?: string;
  severity?: string;
}

interface MedicationRecord {
  id: string;
  name: string;
  dosage?: string;
  frequency?: string;
  startDate?: string;
  endDate?: string;
}

interface EmergencyContact {
  id: string;
  name: string;
  relationship?: string;
  phone: string;
  email?: string;
}

interface MedicalRecords {
  pet: PetDetails;
  vaccinations: VaccinationRecord[];
  surgeries: SurgeryRecord[];
  allergies: AllergyRecord[];
  medications: MedicationRecord[];
  emergencyContacts: EmergencyContact[];
}

const EMPTY_RECORDS: MedicalRecords = {
  pet: { id: '', name: '', species: '' },
  vaccinations: [],
  surgeries: [],
  allergies: [],
  medications: [],
  emergencyContacts: [],
};

function escapeCsvValue(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsv(rows: Array<Array<unknown>>): string {
  return rows.map((row) => row.map(escapeCsvValue).join(',')).join('\r\n');
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildCsv(records: MedicalRecords): string {
  const sections: string[] = [];

  sections.push(
    toCsv([
      ['Pet Details'],
      ['Name', 'Species', 'Breed', 'Date of Birth', 'Weight', 'Microchip ID'],
      [
        records.pet.name,
        records.pet.species,
        records.pet.breed,
        records.pet.dateOfBirth,
        records.pet.weight,
        records.pet.microchipId,
      ],
    ]),
  );

  sections.push(
    toCsv([
      ['Vaccinations'],
      ['Name', 'Date Administered', 'Next Due Date', 'Administered By'],
      ...records.vaccinations.map((v) => [
        v.name,
        v.dateAdministered,
        v.nextDueDate,
        v.administeredBy,
      ]),
    ]),
  );

  sections.push(
    toCsv([
      ['Surgeries'],
      ['Procedure', 'Date', 'Surgeon', 'Notes'],
      ...records.surgeries.map((s) => [s.procedure, s.date, s.surgeon, s.notes]),
    ]),
  );

  sections.push(
    toCsv([
      ['Allergies'],
      ['Allergen', 'Reaction', 'Severity'],
      ...records.allergies.map((a) => [a.allergen, a.reaction, a.severity]),
    ]),
  );

  sections.push(
    toCsv([
      ['Current Medications'],
      ['Name', 'Dosage', 'Frequency', 'Start Date', 'End Date'],
      ...records.medications.map((m) => [
        m.name,
        m.dosage,
        m.frequency,
        m.startDate,
        m.endDate,
      ]),
    ]),
  );

  sections.push(
    toCsv([
      ['Emergency Contacts'],
      ['Name', 'Relationship', 'Phone', 'Email'],
      ...records.emergencyContacts.map((c) => [
        c.name,
        c.relationship,
        c.phone,
        c.email,
      ]),
    ]),
  );

  return sections.join('\r\n\r\n');
}

function buildPrintableHtml(records: MedicalRecords): string {
  const table = (headers: string[], rows: Array<Array<unknown>>) => {
    const head = headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('');
    const body = rows.length
      ? rows
          .map(
            (row) =>
              `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`,
          )
          .join('')
      : `<tr><td colspan="${headers.length}">None recorded</td></tr>`;
    return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
  };

  const pet = records.pet;

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Medical Records - ${escapeHtml(pet.name)}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color: #111; margin: 24px; }
  h1 { font-size: 22px; margin-bottom: 4px; }
  h2 { font-size: 16px; margin-top: 24px; border-bottom: 1px solid #ccc; padding-bottom: 4px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; }
  th, td { border: 1px solid #ccc; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #f3f3f3; }
  .meta { font-size: 12px; color: #444; }
  @media print { body { margin: 12mm; } }
</style>
</head>
<body>
  <h1>Medical Records: ${escapeHtml(pet.name)}</h1>
  <p class="meta">
    Species: ${escapeHtml(pet.species)} | Breed: ${escapeHtml(pet.breed)} |
    Date of Birth: ${escapeHtml(pet.dateOfBirth)} | Weight: ${escapeHtml(pet.weight)} |
    Microchip ID: ${escapeHtml(pet.microchipId)}
  </p>

  <h2>Vaccination History</h2>
  ${table(
    ['Name', 'Date Administered', 'Next Due Date', 'Administered By'],
    records.vaccinations.map((v) => [
      v.name,
      v.dateAdministered,
      v.nextDueDate,
      v.administeredBy,
    ]),
  )}

  <h2>Surgery Records</h2>
  ${table(
    ['Procedure', 'Date', 'Surgeon', 'Notes'],
    records.surgeries.map((s) => [s.procedure, s.date, s.surgeon, s.notes]),
  )}

  <h2>Allergies</h2>
  ${table(
    ['Allergen', 'Reaction', 'Severity'],
    records.allergies.map((a) => [a.allergen, a.reaction, a.severity]),
  )}

  <h2>Current Medications</h2>
  ${table(
    ['Name', 'Dosage', 'Frequency', 'Start Date', 'End Date'],
    records.medications.map((m) => [
      m.name,
      m.dosage,
      m.frequency,
      m.startDate,
      m.endDate,
    ]),
  )}

  <h2>Emergency Contacts</h2>
  ${table(
    ['Name', 'Relationship', 'Phone', 'Email'],
    records.emergencyContacts.map((c) => [
      c.name,
      c.relationship,
      c.phone,
      c.email,
    ]),
  )}
</body>
</html>`;
}

function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function MedicalRecordsPage() {
  const params = useParams<{ id: string }>();
  const petId = params?.id;
  const [records, setRecords] = useState<MedicalRecords>(EMPTY_RECORDS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [canExport, setCanExport] = useState(false);

  useEffect(() => {
    if (!petId) return;
    let cancelled = false;

    async function load() {
      try {
        setLoading(true);
        const response = await fetch(`/api/pets/${petId}/medical-records`, {
          credentials: 'include',
        });
        if (!response.ok) {
          throw new Error('Unable to load medical records');
        }
        const data = (await response.json()) as MedicalRecords & {
          permissions?: { canExport?: boolean };
        };
        if (cancelled) return;
        setRecords({
          pet: data.pet ?? EMPTY_RECORDS.pet,
          vaccinations: data.vaccinations ?? [],
          surgeries: data.surgeries ?? [],
          allergies: data.allergies ?? [],
          medications: data.medications ?? [],
          emergencyContacts: data.emergencyContacts ?? [],
        });
        setCanExport(Boolean(data.permissions?.canExport));
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load medical records');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [petId]);

  const safeName = useMemo(
    () => (records.pet.name || 'pet').replace(/[^a-z0-9-_]+/gi, '-').toLowerCase(),
    [records.pet.name],
  );

  const handleExportCsv = () => {
    if (!canExport) return;
    downloadBlob(buildCsv(records), `${safeName}-medical-records.csv`, 'text/csv;charset=utf-8;');
  };

  const handleExportPdf = () => {
    if (!canExport) return;
    const html = buildPrintableHtml(records);
    const printWindow = window.open('', '_blank', 'noopener,noreferrer');
    if (!printWindow) {
      downloadBlob(html, `${safeName}-medical-records.html`, 'text/html;charset=utf-8;');
      return;
    }
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  };

  if (loading) {
    return <div className="p-6">Loading medical records...</div>;
  }

  if (error) {
    return <div className="p-6 text-red-600">{error}</div>;
  }

  return (
    <div className="p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Medical Records</h1>
          <p className="text-sm text-gray-600">{records.pet.name}</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!canExport}
            className="rounded border px-4 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={!canExport}
            className="rounded border px-4 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            Export PDF
          </button>
        </div>
      </div>

      {!canExport && (
        <p className="mb-4 text-sm text-gray-600">
          Export is available to the pet owner or an authorized veterinarian.
        </p>
      )}

      <section className="mb-6">
        <h2 className="mb-2 text-lg font-medium">Pet Details</h2>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <dt className="text-gray-600">Species</dt>
          <dd>{records.pet.species}</dd>
          <dt className="text-gray-600">Breed</dt>
          <dd>{records.pet.breed || '-'}</dd>
          <dt className="text-gray-600">Date of Birth</dt>
          <dd>{records.pet.dateOfBirth || '-'}</dd>
          <dt className="text-gray-600">Weight</dt>
          <dd>{records.pet.weight || '-'}</dd>
          <dt className="text-gray-600">Microchip ID</dt>
          <dd>{records.pet.microchipId || '-'}</dd>
        </dl>
      </section>

      <section className="mb-6">
        <h2 className="mb-2 text-lg font-medium">Vaccination History</h2>
        {records.vaccinations.length === 0 ? (
          <p className="text-sm text-gray-600">No vaccinations recorded.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {records.vaccinations.map((v) => (
              <li key={v.id}>
                {v.name} - {v.dateAdministered}
                {v.nextDueDate ? ` (next due ${v.nextDueDate})` : ''}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mb-6">
        <h2 className="mb-2 text-lg font-medium">Surgery Records</h2>
        {records.surgeries.length === 0 ? (
          <p className="text-sm text-gray-600">No surgeries recorded.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {records.surgeries.map((s) => (
              <li key={s.id}>
                {s.procedure} - {s.date}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mb-6">
        <h2 className="mb-2 text-lg font-medium">Allergies</h2>
        {records.allergies.length === 0 ? (
          <p className="text-sm text-gray-600">No allergies recorded.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {records.allergies.map((a) => (
              <li key={a.id}>
                {a.allergen}
                {a.reaction ? ` - ${a.reaction}` : ''}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mb-6">
        <h2 className="mb-2 text-lg font-medium">Current Medications</h2>
        {records.medications.length === 0 ? (
          <p className="text-sm text-gray-600">No current medications.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {records.medications.map((m) => (
              <li key={m.id}>
                {m.name}
                {m.dosage ? ` - ${m.dosage}` : ''}
                {m.frequency ? ` (${m.frequency})` : ''}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mb-6">
        <h2 className="mb-2 text-lg font-medium">Emergency Contacts</h2>
        {records.emergencyContacts.length === 0 ? (
          <p className="text-sm text-gray-600">No emergency contacts recorded.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {records.emergencyContacts.map((c) => (
              <li key={c.id}>
                {c.name} - {c.phone}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
