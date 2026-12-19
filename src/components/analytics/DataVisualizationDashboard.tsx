/**
 * Data Visualization Dashboard
 * Interactive charts and graphs for pet health trends, vaccination schedules,
 * weight tracking, and geographic vet clinic locations.
 */

import React, { useState, useMemo, useCallback } from 'react';
import {
  LineChart, Line, BarChart, Bar, AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  PieChart, Pie, Cell, ComposedChart, RadialBarChart, RadialBar,
  type PieLabelRenderProps,
} from 'recharts';
import {
  Download, Calendar, Weight, Activity, Syringe,
  MapPin, TrendingUp, Filter, RefreshCw,
} from 'lucide-react';
import { useChartTheme, type ChartThemeColors } from '@/contexts/ThemeContext';

// ── Types ──

export interface WeightDataPoint {
  date: string;
  weight: number;
  petName?: string;
}

export interface VaccinationDataPoint {
  date: string;
  vaccine: string;
  status: 'completed' | 'upcoming' | 'overdue';
  petName?: string;
}

export interface HealthMetric {
  metric: string;
  value: number;
  unit: string;
  normalRange: { min: number; max: number };
  timestamp: string;
}

export interface VetLocation {
  name: string;
  city: string;
  region: string;
  pets: number;
  rating: number;
}

export interface DashboardData {
  weightHistory: WeightDataPoint[];
  vaccinations: VaccinationDataPoint[];
  healthMetrics: HealthMetric[];
  vetLocations: VetLocation[];
  summary: {
    totalPets: number;
    upcomingVaccinations: number;
    averageWeight: number;
    abnormalResults: number;
  };
}

// ── Time Range Filter ──

type TimeRange = '1M' | '3M' | '6M' | '1Y' | 'ALL';

const TIME_RANGES: { label: string; value: TimeRange }[] = [
  { label: '1 Month', value: '1M' },
  { label: '3 Months', value: '3M' },
  { label: '6 Months', value: '6M' },
  { label: '1 Year', value: '1Y' },
  { label: 'All Time', value: 'ALL' },
];

function filterByTimeRange<T extends { date?: string; timestamp?: string }>(
  data: T[],
  range: TimeRange
): T[] {
  if (range === 'ALL') return data;
  const now = Date.now();
  const msMap: Record<TimeRange, number> = {
    '1M': 30 * 24 * 60 * 60 * 1000,
    '3M': 90 * 24 * 60 * 60 * 1000,
    '6M': 180 * 24 * 60 * 60 * 1000,
    '1Y': 365 * 24 * 60 * 60 * 1000,
    ALL: Infinity,
  };
  const cutoff = now - (msMap[range] || msMap['1Y']);
  return data.filter((item) => {
    const ts = item.date || item.timestamp;
    return ts ? new Date(ts).getTime() >= cutoff : true;
  });
}

// ── Export Utilities ──

function exportToCSV(filename: string, headers: string[], rows: unknown[][]): void {
  const headerRow = headers.join(',');
  const dataRows = rows.map((row) => row.map((cell) => JSON.stringify(cell)).join(','));
  const csv = [headerRow, ...dataRows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}_${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

// ── Custom Tooltip ──

const CustomTooltip = ({ active, payload, label }: { active?: boolean; payload?: any[]; label?: string }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white dark:bg-slate-800 p-3 rounded-xl shadow-lg border border-gray-100 dark:border-slate-700 text-sm">
      <p className="font-semibold text-gray-800 dark:text-slate-100 mb-1">{label}</p>
      {payload.map((entry, idx) => (
        <p key={idx} style={{ color: entry.color }}>
          {entry.name}: <span className="font-bold">{entry.value}</span>
        </p>
      ))}
    </div>
  );
};

// ── Sub-Components ──

interface WeightChartProps {
  data: WeightDataPoint[];
  timeRange: TimeRange;
  onExport: () => void;
  chart: ChartThemeColors;
}

function WeightChart({ data, timeRange, onExport, chart }: WeightChartProps) {
  const filtered = useMemo(() => filterByTimeRange(data, timeRange), [data, timeRange]);
  const chartData = useMemo(
    () =>
      filtered.map((d) => ({
        ...d,
        dateFormatted: new Date(d.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      })),
    [filtered]
  );

  if (!chartData.length) {
    return (
      <div className="h-64 flex items-center justify-center bg-gray-50 dark:bg-slate-900/40 rounded-2xl border border-dashed border-gray-200 dark:border-slate-600 text-gray-400 dark:text-slate-400">
        No weight data available for this period.
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-bold text-blue-700 dark:text-blue-300">Weight & Growth Tracking</h3>
        <button onClick={onExport} className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-full bg-gray-100 dark:bg-slate-700 text-gray-600 dark:text-slate-200 hover:bg-gray-200 dark:hover:bg-slate-600 transition-colors">
          <Download className="w-3.5 h-3.5" /> Export
        </button>
      </div>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <defs>
              <linearGradient id="weightGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chart.grid} />
            <XAxis dataKey="dateFormatted" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: chart.axis }} />
            <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: chart.axis }} unit=" kg" />
            <Tooltip content={<CustomTooltip />} cursor={{ stroke: chart.axis }} />
            <Area type="monotone" dataKey="weight" stroke="#3b82f6" strokeWidth={2} fill="url(#weightGradient)" name="Weight" unit=" kg" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

interface VaccinationScheduleChartProps {
  data: VaccinationDataPoint[];
  timeRange: TimeRange;
  onExport: () => void;
  chart: ChartThemeColors;
}

function VaccinationScheduleChart({ data, timeRange, onExport, chart }: VaccinationScheduleChartProps) {
  const filtered = useMemo(() => filterByTimeRange(data as any, timeRange) as VaccinationDataPoint[], [data, timeRange]);

  const chartData = useMemo(() => {
    const grouped: Record<string, { completed: number; upcoming: number; overdue: number }> = {};
    filtered.forEach((d) => {
      if (!grouped[d.vaccine]) {
        grouped[d.vaccine] = { completed: 0, upcoming: 0, overdue: 0 };
      }
      grouped[d.vaccine][d.status]++;
    });
    return Object.entries(grouped).map(([vaccine, counts]) => ({ vaccine, ...counts }));
  }, [filtered]);

  if (!chartData.length) {
    return (
      <div className="h-64 flex items-center justify-center bg-gray-50 dark:bg-slate-900/40 rounded-2xl border border-dashed border-gray-200 dark:border-slate-600 text-gray-400 dark:text-slate-400">
        No vaccination data available.
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-bold text-blue-700 dark:text-blue-300">Vaccination Schedule</h3>
        <button onClick={onExport} className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-full bg-gray-100 dark:bg-slate-700 text-gray-600 dark:text-slate-200 hover:bg-gray-200 dark:hover:bg-slate-600 transition-colors">
          <Download className="w-3.5 h-3.5" /> Export
        </button>
      </div>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }} layout="vertical">
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={chart.grid} />
            <XAxis type="number" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: chart.axis }} />
            <YAxis dataKey="vaccine" type="category" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: chart.axis }} width={100} />
            <Tooltip
              contentStyle={{ backgroundColor: chart.tooltipBackground, color: chart.tooltipText, borderRadius: '12px', border: 'none', boxShadow: chart.tooltipShadow }}
              cursor={{ fill: chart.cursor }}
            />
            <Legend wrapperStyle={{ color: chart.tooltipText }} />
            <Bar dataKey="completed" name="Completed" fill="#10b981" radius={[0, 4, 4, 0]} stackId="a" />
            <Bar dataKey="upcoming" name="Upcoming" fill="#3b82f6" radius={[0, 4, 4, 0]} stackId="a" />
            <Bar dataKey="overdue" name="Overdue" fill="#ef4444" radius={[0, 4, 4, 0]} stackId="a" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

interface HealthMetricsChartProps {
  data: HealthMetric[];
  timeRange: TimeRange;
  onExport: () => void;
  chart: ChartThemeColors;
}

function HealthMetricsChart({ data, timeRange, onExport, chart }: HealthMetricsChartProps) {
  const filtered = useMemo(() => filterByTimeRange(data as any, timeRange) as HealthMetric[], [data, timeRange]);
  const [selectedMetric, setSelectedMetric] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const unique = [...new Set(filtered.map((d) => d.metric))];
    return unique;
  }, [filtered]);

  const activeMetric = selectedMetric || metrics[0] || '';

  const metricData = useMemo(
    () =>
      filtered
        .filter((d) => d.metric === activeMetric)
        .map((d) => ({
          ...d,
          dateFormatted: new Date(d.timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
          aboveRange: d.value > d.normalRange.max,
          belowRange: d.value < d.normalRange.min,
        })),
    [filtered, activeMetric]
  );

  if (!metrics.length) {
    return (
      <div className="h-64 flex items-center justify-center bg-gray-50 dark:bg-slate-900/40 rounded-2xl border border-dashed border-gray-200 dark:border-slate-600 text-gray-400 dark:text-slate-400">
        No health metrics available.
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-bold text-blue-700 dark:text-blue-300">Health Metrics</h3>
        <button onClick={onExport} className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-full bg-gray-100 dark:bg-slate-700 text-gray-600 dark:text-slate-200 hover:bg-gray-200 dark:hover:bg-slate-600 transition-colors">
          <Download className="w-3.5 h-3.5" /> Export
        </button>
      </div>
      <div className="flex flex-wrap gap-2 mb-4">
        {metrics.map((m) => (
          <button
            key={m}
            onClick={() => setSelectedMetric(m)}
            className={`px-3 py-1 text-xs rounded-full border transition-colors ${
              activeMetric === m
                ? 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-900/40 dark:text-blue-200 dark:border-blue-800'
                : 'bg-white text-gray-500 border-gray-200 hover:bg-gray-50 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-600 dark:hover:bg-slate-700'
            }`}
          >
            {m}
          </button>
        ))}
      </div>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={metricData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chart.grid} />
            <XAxis dataKey="dateFormatted" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: chart.axis }} />
            <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: chart.axis }} />
            <Tooltip content={<CustomTooltip />} />
            <Legend wrapperStyle={{ color: chart.tooltipText }} />
            <Area
              type="monotone"
              dataKey="value"
              stroke="#3b82f6"
              fill="#3b82f6"
              fillOpacity={0.15}
              strokeWidth={2}
              name={activeMetric}
              dot={(props: any) => {
                const { cx, cy, payload } = props;
                if (payload.aboveRange) return <circle cx={cx} cy={cy} r={4} fill="#ef4444" stroke={chart.tooltipBackground} strokeWidth={2} />;
                if (payload.belowRange) return <circle cx={cx} cy={cy} r={4} fill="#f59e0b" stroke={chart.tooltipBackground} strokeWidth={2} />;
                return <circle cx={cx} cy={cy} r={3} fill="#3b82f6" stroke={chart.tooltipBackground} strokeWidth={1.5} />;
              }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="flex items-center justify-center gap-4 mt-3 text-xs text-gray-500 dark:text-slate-400">
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-red-500 inline-block"></span> Above range</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-amber-500 inline-block"></span> Below range</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-blue-500 inline-block"></span> Normal</span>
      </div>
    </div>
  );
}

interface VetLocationChartProps {
  data: VetLocation[];
  onExport: () => void;
  chart: ChartThemeColors;
}

function VetLocationChart({ data, onExport, chart }: VetLocationChartProps) {
  const chartData = useMemo(() => {
    const grouped: Record<string, number> = {};
    data.forEach((loc) => {
      grouped[loc.region] = (grouped[loc.region] || 0) + loc.pets;
    });
    return Object.entries(grouped)
      .map(([region, pets]) => ({ region, pets }))
      .sort((a, b) => b.pets - a.pets);
  }, [data]);

  const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];

  if (!chartData.length) {
    return (
      <div className="h-64 flex items-center justify-center bg-gray-50 dark:bg-slate-900/40 rounded-2xl border border-dashed border-gray-200 dark:border-slate-600 text-gray-400 dark:text-slate-400">
        No geographic data available.
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-bold text-blue-700 dark:text-blue-300">Vet Clinic Distribution</h3>
        <button onClick={onExport} className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-full bg-gray-100 dark:bg-slate-700 text-gray-600 dark:text-slate-200 hover:bg-gray-200 dark:hover:bg-slate-600 transition-colors">
          <Download className="w-3.5 h-3.5" /> Export
        </button>
      </div>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              cx="50%"
              cy="50%"
              outerRadius={80}
              fill="#8884d8"
              dataKey="pets"
              nameKey="region"
              label={(props: PieLabelRenderProps) => {
                const name = String(props.name ?? 'Unknown');
                return typeof props.percent === 'number' && Number.isFinite(props.percent)
                  ? `${name} ${(props.percent * 100).toFixed(0)}%`
                  : name;
              }}
            >
              {chartData.map((_, index) => (
                <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{ backgroundColor: chart.tooltipBackground, color: chart.tooltipText, borderRadius: '12px', border: 'none', boxShadow: chart.tooltipShadow }}
            />
            <Legend wrapperStyle={{ color: chart.tooltipText }} />
          </PieChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ── Summary Cards ──

interface SummaryCardsProps {
  summary: DashboardData['summary'];
}

function SummaryCards({ summary }: SummaryCardsProps) {
  const cards = [
    { label: 'Total Pets', value: summary.totalPets, icon: Activity, color: 'bg-blue-500' },
    { label: 'Upcoming Vaccinations', value: summary.upcomingVaccinations, icon: Syringe, color: 'bg-green-500' },
    { label: 'Avg Weight', value: `${summary.averageWeight.toFixed(1)} kg`, icon: Weight, color: 'bg-purple-500' },
    { label: 'Abnormal Results', value: summary.abnormalResults, icon: TrendingUp, color: 'bg-red-500' },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      {cards.map((card) => (
        <div key={card.label} className="bg-white dark:bg-slate-800 rounded-2xl p-4 shadow-sm border border-gray-100 dark:border-slate-700">
          <div className="flex items-center gap-3">
            <div className={`${card.color} p-2 rounded-xl text-white`}>
              <card.icon className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-gray-500 dark:text-slate-400">{card.label}</p>
              <p className="text-xl font-bold text-gray-800 dark:text-slate-100">{card.value}</p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Main Dashboard Component ──

interface DataVisualizationDashboardProps {
  data: DashboardData;
  className?: string;
}

export default function DataVisualizationDashboard({ data, className = '' }: DataVisualizationDashboardProps) {
  const [timeRange, setTimeRange] = useState<TimeRange>('6M');
  const chart = useChartTheme();

  const handleExportWeight = useCallback(() => {
    exportToCSV('weight_tracking', ['Date', 'Weight (kg)'], data.weightHistory.map((d) => [d.date, d.weight]));
  }, [data.weightHistory]);

  const handleExportVaccination = useCallback(() => {
    exportToCSV('vaccination_schedule', ['Date', 'Vaccine', 'Status'], data.vaccinations.map((d) => [d.date, d.vaccine, d.status]));
  }, [data.vaccinations]);

  const handleExportHealthMetrics = useCallback(() => {
    exportToCSV('health_metrics', ['Metric', 'Value', 'Unit', 'Timestamp'], data.healthMetrics.map((d) => [d.metric, d.value, d.unit, d.timestamp]));
  }, [data.healthMetrics]);

  const handleExportVetLocations = useCallback(() => {
    exportToCSV('vet_clinics', ['Name', 'City', 'Region', 'Pets', 'Rating'], data.vetLocations.map((d) => [d.name, d.city, d.region, d.pets, d.rating]));
  }, [data.vetLocations]);

  const handleExportAll = useCallback(() => {
    handleExportWeight();
    setTimeout(handleExportVaccination, 500);
    setTimeout(handleExportHealthMetrics, 1000);
    setTimeout(handleExportVetLocations, 1500);
  }, [handleExportWeight, handleExportVaccination, handleExportHealthMetrics, handleExportVetLocations]);

  return (
    <div className={`space-y-6 ${className}`}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-blue-800 dark:text-blue-300">Data Visualization Dashboard</h2>
          <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
            Interactive charts for pet health trends and insights
          </p>
        </div>
        <div className="flex items-center gap-3">
          {/* Time Range Filter */}
          <div className="flex items-center gap-1 bg-white dark:bg-slate-800 rounded-full border border-gray-200 dark:border-slate-700 p-1 shadow-sm">
            <Filter className="w-3.5 h-3.5 text-gray-400 dark:text-slate-500 ml-2" />
            {TIME_RANGES.map((r) => (
              <button
                key={r.value}
                onClick={() => setTimeRange(r.value)}
                className={`px-2.5 py-1 text-xs rounded-full transition-colors ${
                  timeRange === r.value
                    ? 'bg-blue-600 text-white'
                    : 'text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-200'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <button
            onClick={handleExportAll}
            className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-full hover:bg-blue-700 transition-colors shadow-sm"
          >
            <Download className="w-4 h-4" /> Export All
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <SummaryCards summary={data.summary} />

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 shadow-lg border border-blue-50 dark:border-slate-700">
          <WeightChart data={data.weightHistory} timeRange={timeRange} onExport={handleExportWeight} chart={chart} />
        </div>
        <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 shadow-lg border border-green-50 dark:border-slate-700">
          <VaccinationScheduleChart data={data.vaccinations} timeRange={timeRange} onExport={handleExportVaccination} chart={chart} />
        </div>
        <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 shadow-lg border border-purple-50 dark:border-slate-700 lg:col-span-2">
          <HealthMetricsChart data={data.healthMetrics} timeRange={timeRange} onExport={handleExportHealthMetrics} chart={chart} />
        </div>
        <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 shadow-lg border border-pink-50 dark:border-slate-700">
          <VetLocationChart data={data.vetLocations} onExport={handleExportVetLocations} chart={chart} />
        </div>
        <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 shadow-lg border border-amber-50 dark:border-slate-700">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold text-blue-700 dark:text-blue-300">Quick Actions</h3>
          </div>
          <div className="space-y-3">
            <button className="w-full flex items-center gap-3 p-3 rounded-xl border border-gray-100 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors text-left">
              <Calendar className="w-5 h-5 text-blue-500" />
              <div>
                <p className="text-sm font-medium text-gray-800 dark:text-slate-100">Schedule Vaccination</p>
                <p className="text-xs text-gray-500 dark:text-slate-400">Book an appointment</p>
              </div>
            </button>
            <button className="w-full flex items-center gap-3 p-3 rounded-xl border border-gray-100 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors text-left">
              <Activity className="w-5 h-5 text-green-500" />
              <div>
                <p className="text-sm font-medium text-gray-800 dark:text-slate-100">Record Health Metrics</p>
                <p className="text-xs text-gray-500 dark:text-slate-400">Add new measurements</p>
              </div>
            </button>
            <button className="w-full flex items-center gap-3 p-3 rounded-xl border border-gray-100 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors text-left">
              <MapPin className="w-5 h-5 text-purple-500" />
              <div>
                <p className="text-sm font-medium text-gray-800 dark:text-slate-100">Find Nearby Vets</p>
                <p className="text-xs text-gray-500 dark:text-slate-400">Explore clinic locations</p>
              </div>
            </button>
            <button className="w-full flex items-center gap-3 p-3 rounded-xl border border-gray-100 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors text-left">
              <RefreshCw className="w-5 h-5 text-amber-500" />
              <div>
                <p className="text-sm font-medium text-gray-800 dark:text-slate-100">Generate Report</p>
                <p className="text-xs text-gray-500 dark:text-slate-400">Download comprehensive report</p>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
