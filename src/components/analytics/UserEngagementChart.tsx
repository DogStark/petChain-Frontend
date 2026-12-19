import React from 'react';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import type { EngagementTrendPoint, FeatureUsage } from '@/lib/api/analyticsAPI';
import { useChartTheme } from '@/contexts/ThemeContext';

export interface UserEngagementChartProps {
  data: EngagementTrendPoint[];
  featureUsage?: FeatureUsage[];
  range?: string;
  onRangeChange?: (range: string) => void;
  rangeOptions?: Array<{ value: string; label: string }>;
}

const UserEngagementChart: React.FC<UserEngagementChartProps> = ({
  data,
  featureUsage = [],
  range,
  onRangeChange,
  rangeOptions = [],
}) => {
  const chart = useChartTheme();

  return (
    <div className="bg-white/60 dark:bg-slate-800/60 backdrop-blur-sm p-6 rounded-3xl shadow-lg border border-transparent hover:shadow-xl transition-all duration-300 hover:scale-[1.02]">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h3 className="text-lg font-bold text-blue-700 dark:text-blue-300">User Engagement</h3>
        {onRangeChange && rangeOptions.length > 0 && (
          <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-slate-300">
            <span className="sr-only">Date range</span>
            <select
              aria-label="Date range"
              value={range}
              onChange={(event) => onRangeChange(event.target.value)}
              className="rounded-full border border-blue-100 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-semibold text-blue-700 dark:text-blue-300 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {rangeOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={{
              top: 5,
              right: 30,
              left: 20,
              bottom: 5,
            }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke={chart.grid} />
            <XAxis dataKey="date" stroke={chart.axis} tick={{ fill: chart.axis }} />
            <YAxis stroke={chart.axis} tick={{ fill: chart.axis }} />
            <Tooltip
              contentStyle={{
                backgroundColor: chart.tooltipBackground,
                color: chart.tooltipText,
                borderRadius: '8px',
                border: 'none',
                boxShadow: chart.tooltipShadow,
              }}
            />
            <Legend wrapperStyle={{ color: chart.tooltipText }} />
            <Line
              type="monotone"
              dataKey="dau"
              name="Daily Active Users"
              stroke="#4f46e5"
              activeDot={{ r: 8 }}
              strokeWidth={2}
            />
            <Line
              type="monotone"
              dataKey="wau"
              name="Weekly Active Users"
              stroke="#10b981"
              strokeWidth={2}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {featureUsage.length > 0 && (
        <div className="mt-6">
          <h4 className="mb-2 text-sm font-semibold text-blue-700 dark:text-blue-300">Feature Usage Breakdown</h4>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                layout="vertical"
                data={featureUsage}
                margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={chart.grid} />
                <XAxis type="number" stroke={chart.axis} tick={{ fill: chart.axis }} />
                <YAxis dataKey="feature" type="category" width={110} stroke={chart.axis} tick={{ fill: chart.axis }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: chart.tooltipBackground,
                    color: chart.tooltipText,
                    borderRadius: '8px',
                    border: 'none',
                    boxShadow: chart.tooltipShadow,
                  }}
                  cursor={{ fill: chart.cursor }}
                />
                <Bar dataKey="users" name="Users" fill="#8884d8" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
};

export default UserEngagementChart;
