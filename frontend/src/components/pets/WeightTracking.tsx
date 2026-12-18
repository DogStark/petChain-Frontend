"use client";

import { useMemo, useRef, useState } from "react";

export interface WeightEntry {
  id: string;
  weight: number;
  unit?: string;
  recordedAt: string;
}

export interface HealthyWeightRange {
  min: number;
  max: number;
}

interface WeightTrackingProps {
  entries: WeightEntry[];
  healthyRange?: HealthyWeightRange;
  unit?: string;
  onLogWeight?: (weight: number, recordedAt: string) => void | Promise<void>;
}

const CHART_WIDTH = 640;
const CHART_HEIGHT = 280;
const PADDING = { top: 24, right: 24, bottom: 40, left: 48 };

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function WeightTracking({
  entries,
  healthyRange,
  unit = "kg",
  onLogWeight,
}: WeightTrackingProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [weightInput, setWeightInput] = useState("");
  const [dateInput, setDateInput] = useState(() => new Date().toISOString().slice(0, 10));
  const [isSaving, setIsSaving] = useState(false);

  const sortedEntries = useMemo(
    () =>
      [...entries].sort(
        (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime()
      ),
    [entries]
  );

  const isOutOfRange = (weight: number): boolean => {
    if (!healthyRange) return false;
    return weight < healthyRange.min || weight > healthyRange.max;
  };

  const { minWeight, maxWeight, points, bandTop, bandBottom } = useMemo(() => {
    const weights = sortedEntries.map((e) => e.weight);
    const candidates = [...weights];
    if (healthyRange) {
      candidates.push(healthyRange.min, healthyRange.max);
    }
    const rawMin = candidates.length ? Math.min(...candidates) : 0;
    const rawMax = candidates.length ? Math.max(...candidates) : 1;
    const span = rawMax - rawMin || 1;
    const min = Math.max(0, rawMin - span * 0.1);
    const max = rawMax + span * 0.1;

    const plotWidth = CHART_WIDTH - PADDING.left - PADDING.right;
    const plotHeight = CHART_HEIGHT - PADDING.top - PADDING.bottom;

    const xFor = (index: number): number => {
      if (sortedEntries.length <= 1) return PADDING.left + plotWidth / 2;
      return PADDING.left + (index / (sortedEntries.length - 1)) * plotWidth;
    };
    const yFor = (weight: number): number =>
      PADDING.top + plotHeight - ((weight - min) / (max - min)) * plotHeight;

    const pts = sortedEntries.map((entry, index) => ({
      entry,
      x: xFor(index),
      y: yFor(entry.weight),
      outOfRange: isOutOfRange(entry.weight),
    }));

    return {
      minWeight: min,
      maxWeight: max,
      points: pts,
      bandTop: healthyRange ? yFor(healthyRange.max) : null,
      bandBottom: healthyRange ? yFor(healthyRange.min) : null,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sortedEntries, healthyRange]);

  const linePath = useMemo(() => {
    if (points.length === 0) return "";
    return points
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");
  }, [points]);

  const yTicks = useMemo(() => {
    const count = 4;
    const ticks: number[] = [];
    for (let i = 0; i <= count; i += 1) {
      ticks.push(minWeight + ((maxWeight - minWeight) * i) / count);
    }
    return ticks;
  }, [minWeight, maxWeight]);

  const handleLogWeight = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = Number.parseFloat(weightInput);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    if (!onLogWeight) return;
    setIsSaving(true);
    try {
      await onLogWeight(parsed, new Date(dateInput).toISOString());
      setWeightInput("");
    } finally {
      setIsSaving(false);
    }
  };

  const handleExport = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(svg);
    const blob = new Blob([source], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "pet-weight-trend.svg";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const plotHeight = CHART_HEIGHT - PADDING.top - PADDING.bottom;

  return (
    <section className="rounded-lg border border-gray-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-base font-semibold text-gray-900">Weight Trend</h3>
        <button
          type="button"
          onClick={handleExport}
          disabled={sortedEntries.length === 0}
          className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Export image
        </button>
      </div>

      {sortedEntries.length === 0 ? (
        <p className="py-8 text-center text-sm text-gray-500">
          No weight entries yet. Log a weight below to start tracking trends.
        </p>
      ) : (
        <svg
          ref={svgRef}
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          role="img"
          aria-label="Weight over time chart"
          className="h-auto w-full"
        >
          <rect x={0} y={0} width={CHART_WIDTH} height={CHART_HEIGHT} fill="#ffffff" />

          {healthyRange && bandTop !== null && bandBottom !== null && (
            <rect
              x={PADDING.left}
              y={bandTop}
              width={CHART_WIDTH - PADDING.left - PADDING.right}
              height={Math.max(0, bandBottom - bandTop)}
              fill="#dcfce7"
              opacity={0.8}
            />
          )}

          {yTicks.map((tick) => {
            const y =
              PADDING.top +
              plotHeight -
              ((tick - minWeight) / (maxWeight - minWeight || 1)) * plotHeight;
            return (
              <g key={tick}>
                <line
                  x1={PADDING.left}
                  x2={CHART_WIDTH - PADDING.right}
                  y1={y}
                  y2={y}
                  stroke="#e5e7eb"
                  strokeWidth={1}
                />
                <text
                  x={PADDING.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize={11}
                  fill="#6b7280"
                >
                  {tick.toFixed(1)}
                </text>
              </g>
            );
          })}

          {linePath && (
            <path d={linePath} fill="none" stroke="#2563eb" strokeWidth={2} />
          )}

          {points.map((point) => (
            <g key={point.entry.id}>
              <circle
                cx={point.x}
                cy={point.y}
                r={point.outOfRange ? 5 : 4}
                fill={point.outOfRange ? "#dc2626" : "#2563eb"}
                stroke="#ffffff"
                strokeWidth={1.5}
              >
                <title>
                  {`${point.entry.weight} ${point.entry.unit ?? unit} on ${formatDate(
                    point.entry.recordedAt
                  )}${point.outOfRange ? " (outside healthy range)" : ""}`}
                </title>
              </circle>
              <text
                x={point.x}
                y={CHART_HEIGHT - PADDING.bottom + 18}
                textAnchor="middle"
                fontSize={11}
                fill="#6b7280"
              >
                {formatDate(point.entry.recordedAt)}
              </text>
            </g>
          ))}

          <text
            x={PADDING.left}
            y={14}
            fontSize={11}
            fill="#6b7280"
          >
            {`Weight (${unit})`}
          </text>
        </svg>
      )}

      {healthyRange && (
        <p className="mt-2 text-xs text-gray-500">
          Healthy range: {healthyRange.min}–{healthyRange.max} {unit}. Red points fall
          outside this range.
        </p>
      )}

      {onLogWeight && (
        <form onSubmit={handleLogWeight} className="mt-4 flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="weight-input" className="block text-xs font-medium text-gray-700">
              Weight ({unit})
            </label>
            <input
              id="weight-input"
              type="number"
              step="0.1"
              min="0"
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              required
              className="mt-1 w-28 rounded-md border border-gray-300 px-2 py-1.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="weight-date" className="block text-xs font-medium text-gray-700">
              Date
            </label>
            <input
              id="weight-date"
              type="date"
              value={dateInput}
              onChange={(e) => setDateInput(e.target.value)}
              required
              className="mt-1 rounded-md border border-gray-300 px-2 py-1.5 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={isSaving}
            className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {isSaving ? "Saving…" : "Log weight"}
          </button>
        </form>
      )}
    </section>
  );
}
