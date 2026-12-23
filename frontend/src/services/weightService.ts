export interface WeightEntry {
  id: string;
  petId: string;
  weight: number;
  unit: 'kg' | 'lb';
  recordedAt: string;
  notes?: string;
}

export interface HealthyWeightRange {
  min: number;
  max: number;
  unit: 'kg' | 'lb';
}

export interface WeightTrendPoint {
  date: string;
  weight: number;
  inRange: boolean;
}

export interface WeightTrendAnalysis {
  points: WeightTrendPoint[];
  range: HealthyWeightRange | null;
  outOfRangeEntries: WeightEntry[];
  trendDirection: 'up' | 'down' | 'stable' | 'unknown';
  changeAmount: number;
}

const API_BASE = '/api/pets';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers ?? {}) },
    ...options,
  });
  if (!response.ok) {
    throw new Error(`Weight service request failed: ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export async function getWeightEntries(petId: string): Promise<WeightEntry[]> {
  return request<WeightEntry[]>(`${API_BASE}/${petId}/weights`);
}

export async function logWeightEntry(
  petId: string,
  payload: { weight: number; unit: 'kg' | 'lb'; recordedAt?: string; notes?: string }
): Promise<WeightEntry> {
  return request<WeightEntry>(`${API_BASE}/${petId}/weights`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getHealthyWeightRange(
  petId: string,
  breed?: string,
  ageMonths?: number
): Promise<HealthyWeightRange | null> {
  const params = new URLSearchParams();
  if (breed) params.set('breed', breed);
  if (typeof ageMonths === 'number') params.set('ageMonths', String(ageMonths));
  const query = params.toString();
  return request<HealthyWeightRange | null>(
    `${API_BASE}/${petId}/weights/healthy-range${query ? `?${query}` : ''}`
  );
}

export function isWeightInRange(weight: number, range: HealthyWeightRange | null): boolean {
  if (!range) return true;
  return weight >= range.min && weight <= range.max;
}

export function buildWeightTrendAnalysis(
  entries: WeightEntry[],
  range: HealthyWeightRange | null
): WeightTrendAnalysis {
  const sorted = [...entries].sort(
    (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime()
  );

  const points: WeightTrendPoint[] = sorted.map((entry) => ({
    date: entry.recordedAt,
    weight: entry.weight,
    inRange: isWeightInRange(entry.weight, range),
  }));

  const outOfRangeEntries = sorted.filter((entry) => !isWeightInRange(entry.weight, range));

  let trendDirection: WeightTrendAnalysis['trendDirection'] = 'unknown';
  let changeAmount = 0;
  if (sorted.length >= 2) {
    const first = sorted[0].weight;
    const last = sorted[sorted.length - 1].weight;
    changeAmount = Number((last - first).toFixed(2));
    if (Math.abs(changeAmount) < 0.01) {
      trendDirection = 'stable';
    } else {
      trendDirection = changeAmount > 0 ? 'up' : 'down';
    }
  }

  return { points, range, outOfRangeEntries, trendDirection, changeAmount };
}

export async function exportWeightChartAsImage(
  chartElement: HTMLElement,
  filename = 'weight-trend.png'
): Promise<void> {
  const svg = chartElement.querySelector('svg');
  if (!svg) {
    throw new Error('No chart SVG found to export');
  }

  const serializer = new XMLSerializer();
  const svgString = serializer.serializeToString(svg);
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Failed to load chart image'));
      image.src = url;
    });

    const canvas = document.createElement('canvas');
    const rect = svg.getBoundingClientRect();
    canvas.width = Math.max(rect.width, 300);
    canvas.height = Math.max(rect.height, 200);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas context unavailable');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

    const link = document.createElement('a');
    link.download = filename;
    link.href = canvas.toDataURL('image/png');
    link.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}
