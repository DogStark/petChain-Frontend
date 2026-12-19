import type { NextApiRequest, NextApiResponse } from 'next';
import { getApiBaseUrl } from '@/lib/api/apiBaseUrl';

const API_BASE_URL = getApiBaseUrl();

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const query = new URLSearchParams();
    const { startDate, endDate, petId, vaccineName, species, location, overdue } = req.query;
    if (startDate) query.set('startDate', String(startDate));
    if (endDate) query.set('endDate', String(endDate));
    if (petId) query.set('petId', String(petId));
    if (vaccineName) query.set('vaccineName', String(vaccineName));
    if (species) query.set('species', String(species));
    if (location) query.set('location', String(location));
    if (overdue) query.set('overdue', String(overdue));

    const backendUrl = `${API_BASE_URL}/analytics/vaccinations/compliance/report?${query.toString()}`;
    const authHeader = req.headers.authorization;
    const response = await fetch(backendUrl, { headers: { ...(authHeader && { Authorization: authHeader }) } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      // Fallback shape for UI
      return res.status(200).json({
        summary: { compliant: 0, nonCompliant: 0, overdue: 0, upcoming: 0, rate: 0, totalPets: 0, overdueVaccines: 0 },
        overdueVaccines: [],
        filters: Object.fromEntries(query.entries()),
        source: 'fallback',
        message: (data as any)?.message || 'Backend report endpoint unavailable; showing fallback.',
      });
    }
    return res.status(200).json(data);
  } catch (err) {
    console.error('Vaccination compliance report error:', err);
    return res.status(500).json({ error: 'Failed to fetch vaccination compliance report' });
  }
}
