"use client";

import { useMemo, useRef, useState } from "react";

export interface WeightEntry {
  id: string;
  weight: number;
  unit?: string;
  recordedAt: string;
}

export interface HealthyRange {
  min: number;
  max: number;
}

interface WeightChartProps {
  entries: WeightEntry[];
  healthyRange?: HealthyRange;
  unit?: string;
  onLogWeight?: (weight: number) => void | Promise<void>;
}

const CHART_WIDTH = 640;
const CHART_HEIGHT = 280;
const PADDING = { top: 24, right: 24, bottom: 40, left: 48 };

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function WeightChart({
  entries,
  healthyRange,
  unit = "kg",
  onLogWeight,
}: WeightChartProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [newWeight, setNewWeight] = useState("");
  const [isLogging, setIsLogging] = useState(false);

  const sorted = useMemo(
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

  const { minValue, maxValue, points, bandTop, bandBottom } = useMemo(() => {
    const weights = sorted.map((e) => e.weight);
    const rangeValues = healthyRange ? [healthyRange.min, healthyRange.max] : [];
    const all = [...weights, ...rangeValues];
    const rawMin = all.length ? Math.min(...all) : 0;
    const rawMax = all.length ? Math.max(...all) : 1;
    const span = rawMax - rawMin || 1;
    const min = rawMin - span * 0.1;
    const max = rawMax + span * 0.1;

    const plotWidth = CHART_WIDTH - PADDING.left - PADDING.right;
    const plotHeight = CHART_HEIGHT - PADDING.top - PADDING.bottom;

    const xFor = (index: number) =>
      sorted.length <= 1
        ? PADDING.left + plotWidth / 2
        : PADDING.left + (index / (sorted.length - 1)) * plotWidth;
    const yFor = (value: number) =>
      PADDING.top + plotHeight - ((value - min) / (max - min)) * plotHeight;

    const pts = sorted.map((entry, index) => ({
      entry,
      x: xFor(index),
      y: yFor(entry.weight),
      outOfRange: isOutOfRange(entry.weight),
    }));

    return {
      minValue: min,
      maxValue: max,
      points: pts,
      bandTop: healthyRange ? yFor(healthyRange.max) : 0,
      bandBottom: healthyRange ? yFor(healthyRange.min) : 0,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sorted, healthyRange]);

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");

  const handleLog = async () => {
    const parsed = parseFloat(newWeight);
    if (!Number.isFinite(parsed) || parsed <= 0 || !onLogWeight) return;
    setIsLogging(true);
    try {
      await onLogWeight(parsed);
      setNewWeight("");
    } finally {
      setIsLogging(false);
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
    link.download = "pet-weight-chart.svg";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const plotWidth = CHART_WIDTH - PADDING.left - PADDING.right;
  const plotHeight = CHART_HEIGHT - PADDING.top - PADDING.bottom;

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-base font-semibold text-gray-900">Weight Trend</h3>
        <button
          type="button"
          onClick={handleExport}
          className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          Export image
        </button>
      </div>

      {sorted.length === 0 ? (
        <p className="py-8 text-center text-sm text-gray-500">
          No weight entries yet. Log a weight below to start tracking.
        </p>
      ) : (
        <svg
          ref={svgRef}
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          width="100%"
          role="img"
          aria-label="Pet weight over time"
          className="h-auto w-full"
        >
          <rect x={0} y={0} width={CHART_WIDTH} height={CHART_HEIGHT} fill="#ffffff" />

          {healthyRange && (
            <rect
              x={PADDING.left}
              y={bandTop}
              width={plotWidth}
              height={Math.max(bandBottom - bandTop, 0)}
              fill="#22c55e"
              fillOpacity={0.12}
            />
          )}

          <line
            x1={PADDING.left}
            y1={PADDING.top + plotHeight}
            x2={PADDING.left + plotWidth}
            y2={PADDING.top + plotHeight}
            stroke="#d1d5db"
          />
          <line
            x1={PADDING.left}
            y1={PADDING.top}
            x2={PADDING.left}
            y2={PADDING.top + plotHeight}
            stroke="#d1d5db"
          />

          <text
            x={PADDING.left - 8}
            y={PADDING.top + 4}
            textAnchor="end"
            fontSize={11}
            fill="#6b7280"
          >
            {maxValue.toFixed(1)}
          </text>
          <text
            x={PADDING.left - 8}
            y={PADDING.top + plotHeight}
            textAnchor="end"
            fontSize={11}
            fill="#6b7280"
          >
            {minValue.toFixed(1)}
          </text>

          {points.length > 1 && (
            <path d={linePath} fill="none" stroke="#2563eb" strokeWidth={2} />
          )}

          {points.map((p) => (
            <g key={p.entry.id}>
              <circle
                cx={p.x}
                cy={p.y}
                r={p.outOfRange ? 6 : 4}
                fill={p.outOfRange ? "#dc2626" : "#2563eb"}
                stroke="#ffffff"
                strokeWidth={1.5}
              >
                <title>
                  {`${p.entry.weight} ${p.entry.unit ?? unit} on ${formatDate(
                    p.entry.recordedAt
                  )}${p.outOfRange ? " (outside healthy range)" : ""}`}
                </title>
              </circle>
              <text
                x={p.x}
                y={CHART_HEIGHT - PADDING.bottom + 18}
                textAnchor="middle"
                fontSize={10}
                fill="#6b7280"
              >
                {formatDate(p.entry.recordedAt)}
              </text>
            </g>
          ))}
        </svg>
      )}

      {healthyRange && (
        <p className="mt-2 text-xs text-gray-500">
          Healthy range: {healthyRange.min}–{healthyRange.max} {unit}. Red points fall
          outside this range.
        </p>
      )}

      {onLogWeight && (
        <div className="mt-4 flex items-end gap-2">
          <label className="flex-1 text-sm text-gray-700">
            <span className="mb-1 block font-medium">Log weight ({unit})</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              min="0"
              value={newWeight}
              onChange={(e) => setNewWeight(e.target.value)}
              className="w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm"
              placeholder={`e.g. 12.5`}
            />
          </label>
          <button
            type="button"
            onClick={handleLog}
            disabled={isLogging || !newWeight}
            className="rounded-md bg-blue-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {isLogging ? "Saving…" : "Log weight"}
          </button>
        </div>
      )}
    </div>
  );
}
