import React, { useMemo, useRef, useState } from 'react';

type WeightEntry = {
  id: string;
  weight: number;
  unit?: 'kg' | 'lb';
  recordedAt: string;
};

type PetProfileProps = {
  petId: string;
  name: string;
  breed?: string;
  ageMonths?: number;
  weightEntries?: WeightEntry[];
  onLogWeight?: (entry: { weight: number; unit: 'kg' | 'lb'; recordedAt: string }) => void | Promise<void>;
};

const CHART_WIDTH = 640;
const CHART_HEIGHT = 280;
const PADDING = { top: 24, right: 24, bottom: 40, left: 48 };

function getHealthyRange(breed?: string, ageMonths?: number): { min: number; max: number } {
  const normalizedBreed = (breed ?? '').toLowerCase();
  let baseMin = 4;
  let baseMax = 12;

  if (normalizedBreed.includes('chihuahua') || normalizedBreed.includes('toy')) {
    baseMin = 1.5;
    baseMax = 4;
  } else if (normalizedBreed.includes('retriever') || normalizedBreed.includes('shepherd')) {
    baseMin = 18;
    baseMax = 40;
  } else if (normalizedBreed.includes('bulldog') || normalizedBreed.includes('pug')) {
    baseMin = 8;
    baseMax = 18;
  }

  if (typeof ageMonths === 'number' && ageMonths < 12) {
    baseMin = Math.max(0.5, baseMin * 0.5);
    baseMax = Math.max(baseMin + 1, baseMax * 0.6);
  } else if (typeof ageMonths === 'number' && ageMonths > 96) {
    baseMin = baseMin * 0.9;
    baseMax = baseMax * 1.1;
  }

  return { min: Number(baseMin.toFixed(1)), max: Number(baseMax.toFixed(1)) };
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function PetProfile({
  petId,
  name,
  breed,
  ageMonths,
  weightEntries = [],
  onLogWeight,
}: PetProfileProps) {
  const chartRef = useRef<SVGSVGElement | null>(null);
  const [weightInput, setWeightInput] = useState('');
  const [unit, setUnit] = useState<'kg' | 'lb'>('kg');
  const [isLogging, setIsLogging] = useState(false);

  const healthyRange = useMemo(() => getHealthyRange(breed, ageMonths), [breed, ageMonths]);

  const sortedEntries = useMemo(
    () =>
      [...weightEntries]
        .filter((entry) => Number.isFinite(entry.weight))
        .sort((a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime()),
    [weightEntries],
  );

  const chartData = useMemo(() => {
    const values = sortedEntries.map((entry) => entry.weight);
    const minValue = Math.min(healthyRange.min, ...values, 0);
    const maxValue = Math.max(healthyRange.max, ...values, 1);
    const range = maxValue - minValue || 1;
    const innerWidth = CHART_WIDTH - PADDING.left - PADDING.right;
    const innerHeight = CHART_HEIGHT - PADDING.top - PADDING.bottom;

    const xForIndex = (index: number) =>
      sortedEntries.length <= 1
        ? PADDING.left + innerWidth / 2
        : PADDING.left + (index / (sortedEntries.length - 1)) * innerWidth;

    const yForValue = (value: number) =>
      PADDING.top + innerHeight - ((value - minValue) / range) * innerHeight;

    return {
      minValue,
      maxValue,
      xForIndex,
      yForValue,
      points: sortedEntries.map((entry, index) => ({
        entry,
        x: xForIndex(index),
        y: yForValue(entry.weight),
        outOfRange: entry.weight < healthyRange.min || entry.weight > healthyRange.max,
      })),
    };
  }, [sortedEntries, healthyRange]);

  const handleLogWeight = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = Number(weightInput);
    if (!Number.isFinite(parsed) || parsed <= 0) return;

    setIsLogging(true);
    try {
      await onLogWeight?.({ weight: parsed, unit, recordedAt: new Date().toISOString() });
      setWeightInput('');
    } finally {
      setIsLogging(false);
    }
  };

  const handleExport = () => {
    const svg = chartRef.current;
    if (!svg) return;

    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(svg);
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${name || petId}-weight-chart.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const bandTop = chartData.yForValue(healthyRange.max);
  const bandBottom = chartData.yForValue(healthyRange.min);
  const polylinePoints = chartData.points.map((point) => `${point.x},${point.y}`).join(' ');

  return (
    <section className="pet-profile">
      <header className="pet-profile__header">
        <h1>{name}</h1>
        {breed ? <p className="pet-profile__breed">{breed}</p> : null}
      </header>

      <div className="weight-chart">
        <div className="weight-chart__toolbar">
          <h2>Weight trend</h2>
          <button type="button" onClick={handleExport} disabled={!sortedEntries.length}>
            Export chart
          </button>
        </div>

        <p className="weight-chart__range">
          Healthy range: {healthyRange.min}–{healthyRange.max} kg
        </p>

        {sortedEntries.length === 0 ? (
          <p className="weight-chart__empty">No weight entries yet. Log the first weight below.</p>
        ) : (
          <svg
            ref={chartRef}
            role="img"
            aria-label={`Weight trend chart for ${name}`}
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            width="100%"
            height={CHART_HEIGHT}
          >
            <rect
              x={PADDING.left}
              y={bandTop}
              width={CHART_WIDTH - PADDING.left - PADDING.right}
              height={Math.max(0, bandBottom - bandTop)}
              fill="#d1fae5"
              opacity="0.7"
            />
            <line
              x1={PADDING.left}
              x2={CHART_WIDTH - PADDING.right}
              y1={bandTop}
              y2={bandTop}
              stroke="#10b981"
              strokeDasharray="4 4"
            />
            <line
              x1={PADDING.left}
              x2={CHART_WIDTH - PADDING.right}
              y1={bandBottom}
              y2={bandBottom}
              stroke="#10b981"
              strokeDasharray="4 4"
            />
            <polyline
              fill="none"
              stroke="#2563eb"
              strokeWidth="2"
              points={polylinePoints}
            />
            {chartData.points.map((point) => (
              <g key={point.entry.id}>
                <circle
                  cx={point.x}
                  cy={point.y}
                  r={point.outOfRange ? 6 : 4}
                  fill={point.outOfRange ? '#dc2626' : '#2563eb'}
                  stroke={point.outOfRange ? '#991b1b' : '#ffffff'}
                  strokeWidth="2"
                >
                  <title>
                    {formatDate(point.entry.recordedAt)}: {point.entry.weight} {point.entry.unit ?? 'kg'}
                    {point.outOfRange ? ' (outside healthy range)' : ''}
                  </title>
                </circle>
                <text
                  x={point.x}
                  y={CHART_HEIGHT - 12}
                  textAnchor="middle"
                  fontSize="11"
                  fill="#6b7280"
                >
                  {formatDate(point.entry.recordedAt)}
                </text>
              </g>
            ))}
          </svg>
        )}

        <form className="weight-chart__form" onSubmit={handleLogWeight}>
          <label>
            Log weight
            <input
              type="number"
              min="0"
              step="0.1"
              value={weightInput}
              onChange={(event) => setWeightInput(event.target.value)}
              placeholder="e.g. 12.5"
              required
            />
          </label>
          <select value={unit} onChange={(event) => setUnit(event.target.value as 'kg' | 'lb')}>
            <option value="kg">kg</option>
            <option value="lb">lb</option>
          </select>
          <button type="submit" disabled={isLogging || !weightInput}>
            {isLogging ? 'Saving…' : 'Add weight'}
          </button>
        </form>
      </div>
    </section>
  );
}
