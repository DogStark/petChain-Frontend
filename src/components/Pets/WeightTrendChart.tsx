import React, { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { useUnitPreference } from '@/hooks/useUnitPreference';
import { convertWeight, type WeightUnit } from '@/utils/unitConversion';
import { weightAPI, type WeightGraphPoint } from '@/lib/api/weightAPI';

export interface WeightTrendChartProps {
  petId: string;
}

type DisplayUnit = 'kg' | 'lb';

interface ChartPoint {
  date: string;
  dateLabel: string;
  weight: number;
}

/** Converts a stored measurement into the requested display unit. */
function toDisplayWeight(point: WeightGraphPoint, unit: DisplayUnit): number | null {
  const from: WeightUnit = point.unit === 'lbs' ? 'lb' : 'kg';
  const converted = convertWeight(point.weight, from, unit);
  return converted === null ? null : Math.round(converted * 10) / 10;
}

export default function WeightTrendChart({ petId }: WeightTrendChartProps) {
  const { system } = useUnitPreference();
  const [points, setPoints] = useState<WeightGraphPoint[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [unitOverride, setUnitOverride] = useState<DisplayUnit | null>(null);

  // Follow the saved/locale unit preference unless the user toggles locally.
  const unit: DisplayUnit = unitOverride ?? (system === 'metric' ? 'kg' : 'lb');

  useEffect(() => {
    if (!petId) return;
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    weightAPI
      .getHistory(petId)
      .then((history) => {
        if (!cancelled) setPoints(history.graphData ?? []);
      })
      .catch(() => {
        if (!cancelled) setError('Unable to load weight history.');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [petId]);

  const chartData = useMemo<ChartPoint[]>(
    () =>
      points
        .map((point) => {
          const weight = toDisplayWeight(point, unit);
          if (weight === null) return null;
          return {
            date: point.date,
            dateLabel: new Date(`${point.date}T00:00:00`).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
            }),
            weight,
          };
        })
        .filter((p): p is ChartPoint => p !== null),
    [points, unit],
  );

  const toggle = (
    <div className="flex gap-1 rounded-full bg-gray-100 p-1 text-xs font-medium" role="group" aria-label="Weight unit">
      {(['kg', 'lb'] as const).map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={unit === option}
          onClick={() => setUnitOverride(option)}
          className={`rounded-full px-3 py-1 transition-colors ${
            unit === option ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          {option === 'kg' ? 'Metric (kg)' : 'Imperial (lb)'}
        </button>
      ))}
    </div>
  );

  if (isLoading) {
    return <p role="status" className="text-sm text-gray-600">Loading weight history…</p>;
  }

  if (error) {
    return <p role="alert" className="text-sm text-red-700">{error}</p>;
  }

  if (chartData.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-2xl border border-dashed border-gray-200 bg-gray-50 text-sm text-gray-500">
        No weight measurements recorded yet.
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex justify-end">{toggle}</div>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
            <XAxis
              dataKey="dateLabel"
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11, fill: '#9ca3af' }}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11, fill: '#9ca3af' }}
              unit={` ${unit}`}
              width={64}
              domain={['auto', 'auto']}
            />
            <Tooltip
              labelFormatter={(_label, payload) => {
                const date = payload?.[0]?.payload?.date as string | undefined;
                return date ? new Date(`${date}T00:00:00`).toLocaleDateString() : '';
              }}
              formatter={(value) => [`${value} ${unit}`, 'Weight']}
            />
            <Line
              type="monotone"
              dataKey="weight"
              stroke="#3b82f6"
              strokeWidth={2}
              dot={{ r: 4, fill: '#3b82f6' }}
              activeDot={{ r: 6 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Weight history in {unit}</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Weight ({unit})</th>
          </tr>
        </thead>
        <tbody>
          {chartData.map((p) => (
            <tr key={p.date}>
              <td>{p.dateLabel}</td>
              <td>{p.weight}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
