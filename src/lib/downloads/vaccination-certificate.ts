export interface VaccinationRecord {
  name: string;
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
  vetContact?: string;
  vaccinations: VaccinationRecord[];
  issuedDate?: string;
}

export type PaperSize = 'a4' | 'letter';

export interface CertificateDownloadOptions {
  paperSize?: PaperSize;
  fileName?: string;
}

const PAPER_DIMENSIONS: Record<PaperSize, { width: number; height: number }> = {
  a4: { width: 595.28, height: 841.89 },
  letter: { width: 612, height: 792 },
};

function escapePdfText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function buildPdfContent(data: VaccinationCertificateData, paperSize: PaperSize): string {
  const { width, height } = PAPER_DIMENSIONS[paperSize];
  const lines: string[] = [];
  let y = height - 60;

  const addLine = (text: string, size = 11, bold = false) => {
    const font = bold ? '/F2' : '/F1';
    lines.push(`BT ${font} ${size} Tf 50 ${y} Td (${escapePdfText(text)}) Tj ET`);
    y -= size + 8;
  };

  addLine('Vaccination Certificate', 20, true);
  y -= 10;
  addLine(`Pet: ${data.petName}`, 12, true);
  if (data.petSpecies) addLine(`Species: ${data.petSpecies}`);
  if (data.petBreed) addLine(`Breed: ${data.petBreed}`);
  if (data.petDateOfBirth) addLine(`Date of Birth: ${data.petDateOfBirth}`);
  y -= 6;
  addLine(`Owner: ${data.ownerName}`, 12, true);
  if (data.ownerContact) addLine(`Contact: ${data.ownerContact}`);
  y -= 6;
  addLine(`Veterinarian: ${data.vetName}`, 12, true);
  if (data.vetClinic) addLine(`Clinic: ${data.vetClinic}`);
  if (data.vetContact) addLine(`Contact: ${data.vetContact}`);
  y -= 10;
  addLine('Vaccinations', 14, true);

  if (data.vaccinations.length === 0) {
    addLine('No vaccination records available.');
  } else {
    data.vaccinations.forEach((v, index) => {
      addLine(`${index + 1}. ${v.name}`, 11, true);
      addLine(`   Administered: ${v.dateAdministered}`);
      if (v.nextDueDate) addLine(`   Next Due: ${v.nextDueDate}`);
      if (v.batchNumber) addLine(`   Batch: ${v.batchNumber}`);
      if (v.notes) addLine(`   Notes: ${v.notes}`);
      y -= 4;
    });
  }

  y -= 10;
  addLine(`Issued: ${data.issuedDate ?? new Date().toISOString().split('T')[0]}`);

  return lines.join('\n');
}

export function generateVaccinationCertificatePdf(
  data: VaccinationCertificateData,
  options: CertificateDownloadOptions = {}
): Blob {
  const paperSize = options.paperSize ?? 'a4';
  const { width, height } = PAPER_DIMENSIONS[paperSize];
  const content = buildPdfContent(data, paperSize);

  const objects: string[] = [];
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  objects.push(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`
  );
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((obj, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((offset) => {
    pdf += `${offset.toString().padStart(10, '0')} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new Blob([pdf], { type: 'application/pdf' });
}

export function downloadVaccinationCertificate(
  data: VaccinationCertificateData,
  options: CertificateDownloadOptions = {}
): void {
  const blob = generateVaccinationCertificatePdf(data, options);
  const fileName =
    options.fileName ??
    `vaccination-certificate-${data.petName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
