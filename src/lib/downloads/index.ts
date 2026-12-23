export interface VaccinationRecord {
  id?: string;
  vaccineName: string;
  dateAdministered: string;
  nextDueDate?: string;
  batchNumber?: string;
  notes?: string;
}

export interface VaccinationCertificateData {
  petName: string;
  petSpecies?: string;
  petBreed?: string;
  petDateOfBirth?: string;
  ownerName: string;
  ownerContact?: string;
  vetName: string;
  vetClinic?: string;
  vetLicenseNumber?: string;
  vaccinations: VaccinationRecord[];
  issuedDate?: string;
}

export type CertificatePaperSize = 'A4' | 'Letter';

export interface DownloadCertificateOptions {
  paperSize?: CertificatePaperSize;
  fileName?: string;
}

const PAPER_DIMENSIONS: Record<CertificatePaperSize, { width: string; height: string }> = {
  A4: { width: '210mm', height: '297mm' },
  Letter: { width: '8.5in', height: '11in' },
};

function escapeHtml(value: string | undefined | null): string {
  if (!value) return '';
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDate(value: string | undefined): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return escapeHtml(value);
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function buildVaccinationCertificateHtml(
  data: VaccinationCertificateData,
  options: DownloadCertificateOptions = {},
): string {
  const paperSize = options.paperSize ?? 'A4';
  const { width, height } = PAPER_DIMENSIONS[paperSize];
  const issuedDate = data.issuedDate ?? new Date().toISOString();

  const rows = data.vaccinations
    .map(
      (v) => `
        <tr>
          <td>${escapeHtml(v.vaccineName)}</td>
          <td>${formatDate(v.dateAdministered)}</td>
          <td>${formatDate(v.nextDueDate)}</td>
          <td>${escapeHtml(v.batchNumber) || '—'}</td>
          <td>${escapeHtml(v.notes) || '—'}</td>
        </tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Vaccination Certificate - ${escapeHtml(data.petName)}</title>
<style>
  @page { size: ${paperSize}; margin: 16mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
    color: #1f2937;
    width: ${width};
    min-height: ${height};
    padding: 16mm;
  }
  h1 { font-size: 22px; margin: 0 0 4px; }
  .subtitle { color: #6b7280; font-size: 12px; margin-bottom: 24px; }
  .section { margin-bottom: 20px; }
  .section h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.05em; color: #374151; margin: 0 0 8px; border-bottom: 1px solid #e5e7eb; padding-bottom: 4px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 24px; font-size: 13px; }
  .label { color: #6b7280; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { text-align: left; padding: 8px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
  th { background: #f9fafb; font-weight: 600; }
  .footer { margin-top: 32px; font-size: 11px; color: #6b7280; }
</style>
</head>
<body>
  <h1>Vaccination Certificate</h1>
  <div class="subtitle">Issued ${formatDate(issuedDate)}</div>

  <div class="section">
    <h2>Pet</h2>
    <div class="grid">
      <div><span class="label">Name:</span> ${escapeHtml(data.petName)}</div>
      <div><span class="label">Species:</span> ${escapeHtml(data.petSpecies) || '—'}</div>
      <div><span class="label">Breed:</span> ${escapeHtml(data.petBreed) || '—'}</div>
      <div><span class="label">Date of Birth:</span> ${formatDate(data.petDateOfBirth)}</div>
    </div>
  </div>

  <div class="section">
    <h2>Owner</h2>
    <div class="grid">
      <div><span class="label">Name:</span> ${escapeHtml(data.ownerName)}</div>
      <div><span class="label">Contact:</span> ${escapeHtml(data.ownerContact) || '—'}</div>
    </div>
  </div>

  <div class="section">
    <h2>Veterinarian</h2>
    <div class="grid">
      <div><span class="label">Name:</span> ${escapeHtml(data.vetName)}</div>
      <div><span class="label">Clinic:</span> ${escapeHtml(data.vetClinic) || '—'}</div>
      <div><span class="label">License:</span> ${escapeHtml(data.vetLicenseNumber) || '—'}</div>
    </div>
  </div>

  <div class="section">
    <h2>Vaccinations</h2>
    <table>
      <thead>
        <tr>
          <th>Vaccine</th>
          <th>Administered</th>
          <th>Next Due</th>
          <th>Batch</th>
          <th>Notes</th>
        </tr>
      </thead>
      <tbody>
        ${rows || '<tr><td colspan="5">No vaccination records available.</td></tr>'}
      </tbody>
    </table>
  </div>

  <div class="footer">
    This certificate is generated from the pet profile records and is intended for informational purposes.
  </div>
</body>
</html>`;
}

export function downloadVaccinationCertificate(
  data: VaccinationCertificateData,
  options: DownloadCertificateOptions = {},
): void {
  if (typeof window === 'undefined') return;

  const html = buildVaccinationCertificateHtml(data, options);
  const fileName =
    options.fileName ??
    `vaccination-certificate-${data.petName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`;

  const printWindow = window.open('', '_blank', 'noopener,noreferrer');
  if (!printWindow) {
    // Fallback: trigger a download of the printable HTML document.
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName.replace(/\.pdf$/, '.html');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return;
  }

  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
  printWindow.focus();
  printWindow.onload = () => {
    printWindow.print();
  };
}
