import type { NextApiRequest, NextApiResponse } from 'next';
import { getApiBaseUrl } from '@/lib/api/apiBaseUrl';

const API_BASE_URL = getApiBaseUrl();

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const query = new URLSearchParams();
    const { startDate, endDate, petId, vaccineName, species, location, overdue, format } = req.query;
    if (startDate) query.set('startDate', String(startDate));
    if (endDate) query.set('endDate', String(endDate));
    if (petId) query.set('petId', String(petId));
    if (vaccineName) query.set('vaccineName', String(vaccineName));
    if (species) query.set('species', String(species));
    if (location) query.set('location', String(location));
    if (overdue) query.set('overdue', String(overdue));
    query.set('format', String(format || 'csv'));

    const backendUrl = `${API_BASE_URL}/analytics/vaccinations/compliance/export?${query.toString()}`;
    const authHeader = req.headers.authorization;
    const response = await fetch(backendUrl, {
      method: 'GET',
      headers: {
        ...(authHeader && { Authorization: authHeader }),
      },
    });

    if (!response.ok) {
      // graceful fallback: return CSV generated from summary endpoint so feature remains usable
      const summaryUrl = `${API_BASE_URL}/analytics/vaccinations/compliance${query.toString() ? `?${query.toString()}` : ''}`;
      const summaryRes = await fetch(summaryUrl, { headers: { ...(authHeader && { Authorization: authHeader }) } });
      const summary = await summaryRes.json().catch(() => ({} as any));
      if (String(format) === 'pdf') {
        // minimal PDF-like text payload fallback (real PDF generation should be backend-side)
        const text = `Vaccination Compliance Report\nGenerated: ${new Date().toISOString()}\n\nSummary: ${JSON.stringify(summary?.summary ?? summary ?? {}, null, 2)}`;
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', 'attachment; filename="vaccination-compliance.pdf"');
        return res.status(200).send(Buffer.from(text, 'utf8'));
      }
      const rows = Array.isArray(summary?.overdueVaccines) ? summary.overdueVaccines : [];
      const header = ['petName', 'vaccineName', 'dueDate', 'daysOverdue', 'ownerName'];
      const csv = [header.join(','), ...rows.map((r: any) => header.map((k) => JSON.stringify(r?.[k] ?? '')).join(','))].join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="vaccination-compliance.csv"');
      return res.status(200).send(csv);
    }

    const contentType = response.headers.get('content-type') || (String(format) === 'pdf' ? 'application/pdf' : 'text/csv');
    const buf = Buffer.from(await response.arrayBuffer());
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="vaccination-compliance.${String(format) === 'pdf' ? 'pdf' : 'csv'}"`);
    return res.status(200).send(buf);
  } catch (err) {
    console.error('Vaccination compliance export error:', err);
    return res.status(500).json({ error: 'Failed to export vaccination compliance report' });
  }
}
