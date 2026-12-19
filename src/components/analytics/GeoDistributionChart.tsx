import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import { useChartTheme } from '@/contexts/ThemeContext';

export type GeoMetric = 'users' | 'pets' | 'vaccinations' | 'cases';

export interface GeoDistributionPoint {
  region: string;
  users: number;
  pets?: number;
  vaccinations?: number;
  cases?: number;
  /** ISO 3166-1 alpha-2 country code, when the backend provides one. */
  countryCode?: string;
}

export interface GeoDistributionChartProps {
  data: GeoDistributionPoint[];
  /** Optional date-range filter; when provided the chart renders range inputs. */
  dateRange?: { startDate: string; endDate: string };
  onDateRangeChange?: (range: { startDate: string; endDate: string }) => void;
  /** True while a filtered fetch is in flight. */
  loading?: boolean;
}

const METRIC_LABELS: Record<GeoMetric, string> = {
  users: 'Active Users',
  pets: 'Pets',
  vaccinations: 'Vaccinations',
  cases: 'Cases',
};

const GeoDistributionChart: React.FC<GeoDistributionChartProps> = ({
  data,
  dateRange,
  onDateRangeChange,
  loading = false,
}) => {
  const chart = useChartTheme();
  const [metric, setMetric] = useState<GeoMetric>('users');
  const [activeRegion, setActiveRegion] = useState<string | null>(null);

  const metricValue = (entry: GeoDistributionPoint, key: GeoMetric) => {
    const value = entry[key];
    return typeof value === 'number' ? value : 0;
  };

  const chartData = useMemo(
    () =>
      data.map((entry) => ({
        ...entry,
        value: metricValue(entry, metric),
      })),
    [data, metric],
  );

  const total = useMemo(() => chartData.reduce((sum, entry) => sum + entry.value, 0), [chartData]);
  const max = useMemo(() => Math.max(1, ...chartData.map((entry) => entry.value)), [chartData]);
  const selected = useMemo(
    () => data.find((entry) => entry.region === selectedRegion) ?? null,
    [data, selectedRegion],
  );

  const showFilter = Boolean(dateRange && onDateRangeChange);

  return (
    <div className="bg-white/60 dark:bg-slate-800/60 backdrop-blur-sm p-6 rounded-3xl shadow-lg border border-transparent hover:shadow-xl transition-all duration-300 hover:scale-[1.02]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="text-lg font-bold text-blue-700 dark:text-blue-300">Geographic Health Heatmap</h3>
          <p className="text-sm text-gray-700 dark:text-slate-300">Regional distribution with metric toggle and accessible table fallback.</p>
        </div>
        <label className="text-xs font-semibold text-gray-700 dark:text-slate-300">
          Metric
          <select
            aria-label="Select geographic metric"
            value={metric}
            onChange={(e) => setMetric(e.target.value as GeoMetric)}
            className="mt-1 block rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-slate-100 p-2 text-sm"
          >
            {(Object.keys(METRIC_LABELS) as GeoMetric[]).map((key) => (
              <option key={key} value={key}>
                {METRIC_LABELS[key]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {showFilter && dateRange && onDateRangeChange && (
        <div className="mt-4 mb-4 flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="text-xs font-semibold text-gray-700 dark:text-slate-300">
            From
            <input
              type="date"
              value={dateRange.startDate}
              max={dateRange.endDate || undefined}
              onChange={(event) =>
                onDateRangeChange({ ...dateRange, startDate: event.target.value })
              }
              className="mt-1 block w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-slate-100 p-2 text-sm"
            />
          </label>
          <label className="text-xs font-semibold text-gray-700 dark:text-slate-300">
            To
            <input
              type="date"
              value={dateRange.endDate}
              min={dateRange.startDate || undefined}
              onChange={(event) =>
                onDateRangeChange({ ...dateRange, endDate: event.target.value })
              }
              className="mt-1 block w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-slate-100 p-2 text-sm"
            />
          </label>
          {loading && (
            <span role="status" className="text-xs text-gray-600 dark:text-slate-400 sm:pb-2">
              Updating…
            </span>
          )}
        </div>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                layout="vertical"
                data={chartData}
                margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
                onClick={(state) => {
                  const label = state?.activeLabel;
                  if (typeof label === 'string') setSelectedRegion(label);
                }}
                onMouseMove={(state) => {
                  const label = state?.activeLabel;
                  setActiveRegion(typeof label === 'string' ? label : null);
                }}
                onMouseLeave={() => setActiveRegion(null)}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={chart.grid} />
                <XAxis type="number" stroke={chart.axis} tick={{ fill: chart.axis }} />
                <YAxis dataKey="region" type="category" width={100} stroke={chart.axis} tick={{ fill: chart.axis }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: chart.tooltipBackground,
                    color: chart.tooltipText,
                    borderRadius: '8px',
                    border: 'none',
                    boxShadow: chart.tooltipShadow,
                  }}
                  cursor={{ fill: chart.cursor }}
                  formatter={(value: number) => [value.toLocaleString(), METRIC_LABELS[metric]]}
                />
                <Legend wrapperStyle={{ color: chart.tooltipText }} />
                <Bar dataKey="value" name={METRIC_LABELS[metric]} radius={[0, 4, 4, 0]}>
                  {chartData.map((entry) => {
                    const intensity = 0.25 + (entry.value / max) * 0.75;
                    const isSelected = selectedRegion === entry.region;
                    return (
                      <Cell
                        key={entry.region}
                        fill={isSelected ? '#1d4ed8' : `rgba(37, 99, 235, ${intensity.toFixed(2)})`}
                        cursor="pointer"
                      />
                    );
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-3 text-sm text-gray-700 dark:text-slate-300" aria-live="polite">
            {selected
              ? `${selected.region}: ${metricValue(selected, metric).toLocaleString()} ${METRIC_LABELS[metric].toLowerCase()} (${total ? Math.round((metricValue(selected, metric) / total) * 100) : 0}% of visible total).`
              : activeEntry
                ? `${activeEntry.region}: ${activeEntry.users.toLocaleString()} users${
                    typeof activeEntry.pets === 'number'
                      ? `, ${activeEntry.pets.toLocaleString()} pets`
                      : ''
                  }`
                : `${total.toLocaleString()} ${METRIC_LABELS[metric].toLowerCase()} across ${data.length} region${data.length === 1 ? '' : 's'}. Click a bar to zoom into region stats.`}
          </p>
        </div>

        <div className="rounded-2xl border border-blue-100 bg-blue-50/60 p-4" aria-label="Region details">
          <h4 className="text-sm font-bold text-blue-800">Region stats</h4>
          {selected ? (
            <dl className="mt-3 space-y-2 text-sm text-gray-800">
              <div className="flex justify-between gap-3"><dt className="font-semibold">Region</dt><dd>{selected.region}</dd></div>
              <div className="flex justify-between gap-3"><dt>Users</dt><dd>{(selected.users ?? 0).toLocaleString()}</dd></div>
              <div className="flex justify-between gap-3"><dt>Pets</dt><dd>{(selected.pets ?? 0).toLocaleString()}</dd></div>
              <div className="flex justify-between gap-3"><dt>Vaccinations</dt><dd>{(selected.vaccinations ?? 0).toLocaleString()}</dd></div>
              <div className="flex justify-between gap-3"><dt>Cases</dt><dd>{(selected.cases ?? 0).toLocaleString()}</dd></div>
              <button
                type="button"
                onClick={() => setSelectedRegion(null)}
                className="mt-2 rounded-lg border border-blue-700 px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
              >
                Clear selection
              </button>
            </dl>
          ) : (
            <p className="mt-3 text-sm text-gray-700">Select a region from the chart or table to see details.</p>
          )}
        </div>
      </div>

      <details className="mt-4 rounded-lg text-sm">
        <summary className="w-fit cursor-pointer rounded font-semibold text-blue-900 underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-900">
          View accessible data table
        </summary>
        <div className="mt-2 overflow-x-auto">
          <table className="min-w-full border-collapse text-left">
            <caption className="sr-only">Geographic health metrics by region</caption>
            <thead>
              <tr>
                <th scope="col" className="border-b border-gray-500 px-3 py-2 font-bold text-gray-950">Region</th>
                <th scope="col" className="border-b border-gray-500 px-3 py-2 font-bold text-gray-950">Users</th>
                <th scope="col" className="border-b border-gray-500 px-3 py-2 font-bold text-gray-950">Pets</th>
                <th scope="col" className="border-b border-gray-500 px-3 py-2 font-bold text-gray-950">Vaccinations</th>
                <th scope="col" className="border-b border-gray-500 px-3 py-2 font-bold text-gray-950">Cases</th>
              </tr>
            </thead>
            <tbody>
              {data.length ? data.map((entry) => (
                <tr
                  key={entry.region}
                  className={`odd:bg-gray-50 ${selectedRegion === entry.region ? 'bg-blue-50' : ''}`}
                  onClick={() => setSelectedRegion(entry.region)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedRegion(entry.region); } }}
                  tabIndex={0}
                >
                  <th scope="row" className="border-b border-gray-400 px-3 py-2 font-semibold text-gray-950">{entry.region}</th>
                  <td className="border-b border-gray-400 px-3 py-2 text-gray-900">{(entry.users ?? 0).toLocaleString()}</td>
                  <td className="border-b border-gray-400 px-3 py-2 text-gray-900">{(entry.pets ?? 0).toLocaleString()}</td>
                  <td className="border-b border-gray-400 px-3 py-2 text-gray-900">{(entry.vaccinations ?? 0).toLocaleString()}</td>
                  <td className="border-b border-gray-400 px-3 py-2 text-gray-900">{(entry.cases ?? 0).toLocaleString()}</td>
                </tr>
              )) : (
                <tr><td colSpan={5} className="px-3 py-2 text-gray-800">No geographic data available.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
};

export default GeoDistributionChart;
