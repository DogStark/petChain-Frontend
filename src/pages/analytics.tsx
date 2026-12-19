import React, { useState, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Head from 'next/head';
import { Download, RefreshCw } from 'lucide-react';
import { generateAnalyticsData, generateUserEngagement, ENGAGEMENT_RANGE_OPTIONS } from '../lib/analyticsUserData';
import type { EngagementRange } from '../lib/analyticsUserData';
import type { UserEngagement } from '../lib/api/analyticsAPI';
import { useAuth } from '../contexts/AuthContext';
import type { ApiEndpointUsage, ApiUsageTimePeriod } from '../components/analytics/ApiUsageChart';
import { GetServerSideProps } from 'next';
import DataModeChart from '@/components/DataModeChart';
import AnalyticsExportPreview from '@/components/analytics/AnalyticsExportPreview';
import type { RevenueBreakdownPoint } from '@/components/analytics/FinancialReportChart';

const UserEngagementChart = dynamic(() => import('../components/analytics/UserEngagementChart'), {
  ssr: false,
});
const PetHealthChart = dynamic(() => import('../components/analytics/PetHealthChart'), {
  ssr: false,
});
const VaccinationChart = dynamic(() => import('../components/analytics/VaccinationChart'), {
  ssr: false,
});
const GeoDistributionChart = dynamic(() => import('../components/analytics/GeoDistributionChart'), {
  ssr: false,
});
const ApiUsageChart = dynamic(() => import('../components/analytics/ApiUsageChart'), {
  ssr: false,
});
const FinancialReportChart = dynamic(() => import('../components/analytics/FinancialReportChart'), {
  ssr: false,
});

interface AnalyticsData {
  engagementData: { date: string; activeUsers: number; newSignups: number }[];
  healthData: { name: string; value: number; color: string }[];
  vaccinationData: { month: string; compliant: number; nonCompliant: number }[];
  vaccinationBreakdown: { vaccineType: string; compliant: number; nonCompliant: number }[];
  nonCompliantPets: {
    id: string;
    name: string;
    species: string;
    ownerName: string;
    vaccineType: string;
    dueDate: string;
    daysOverdue: number;
  }[];
  geoData: { region: string; users: number; pets?: number; vaccinations?: number; cases?: number }[];
  apiUsageData: { time: string; requests: number; errors: number }[];
  apiEndpointUsage?: ApiEndpointUsage[];
  revenueData: RevenueBreakdownPoint[];
  timestamp: string;
}

const API_USAGE_PERIOD_DAYS: Record<ApiUsageTimePeriod, number> = {
  '24h': 1,
  '7d': 7,
  '30d': 30,
  '90d': 90,
};

function scaleEndpointUsage(endpoints: ApiEndpointUsage[], period: ApiUsageTimePeriod): ApiEndpointUsage[] {
  const factor = API_USAGE_PERIOD_DAYS[period] / API_USAGE_PERIOD_DAYS['7d'];
  return endpoints.map((entry) => ({
    ...entry,
    calls: Math.round(entry.calls * factor),
    errors: Math.round(entry.errors * factor),
  }));
}

const HEALTH_STATUS_COLORS: Record<string, string> = {
  healthy: '#166534',
  'chronic condition': '#92400e',
  critical: '#b91c1c',
  recovering: '#1d4ed8',
};
const HEALTH_FALLBACK_COLORS = ['#1d4ed8', '#166534', '#92400e', '#b91c1c', '#6b21a8', '#0e7490'];

function AccessibleDataTable({ caption, columns, rows }: { caption: string; columns: string[]; rows: Array<Array<string | number>>; }) {
  return (
    <details className="mt-3 rounded-lg text-sm">
      <summary className="w-fit cursor-pointer rounded font-semibold text-blue-900 underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-900">
        View data table: {caption}
      </summary>
      <div className="mt-2 overflow-x-auto">
        <table className="min-w-full border-collapse text-left">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column} scope="col" className="border-b border-gray-500 px-3 py-2 font-bold text-gray-950">{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length ? rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="odd:bg-gray-50">
                {row.map((cell, columnIndex) => columnIndex === 0 ? (
                  <th key={columnIndex} scope="row" className="border-b border-gray-400 px-3 py-2 font-semibold text-gray-950">{cell}</th>
                ) : (
                  <td key={columnIndex} className="border-b border-gray-400 px-3 py-2 text-gray-900">{cell}</td>
                ))}
              </tr>
            )) : (
              <tr><td colSpan={columns.length} className="px-3 py-2 text-gray-800">No chart data available.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </details>
  );
}

const AnalyticsPage = () => {
  const { user, isLoading: authLoading } = useAuth();
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());
  const [exportPreviewOpen, setExportPreviewOpen] = useState(false);
  const [apiUsagePeriod, setApiUsagePeriod] = useState<ApiUsageTimePeriod>('7d');
  const isAdmin = user?.role === 'admin' || user?.role === 'platform_admin' || user?.role === 'clinic_admin';
  const [geoDateRange, setGeoDateRange] = useState<{ startDate: string; endDate: string }>({ startDate: '', endDate: '' });
  const [geoLoading, setGeoLoading] = useState(false);
  const [engagementRange, setEngagementRange] = useState<EngagementRange>('7d');
  const [engagement, setEngagement] = useState<UserEngagement | null>(null);
  const [complianceFilter, setComplianceFilter] = useState({ species: 'all', location: 'all', overdue: 'all' });
  const [complianceExporting, setComplianceExporting] = useState<'pdf' | 'csv' | null>(null);
  const [complianceMessage, setComplianceMessage] = useState<string | null>(null);

  const fetchData = async () => {
    try {
      setLoading(true);
      setError(null);
      const newData = await generateAnalyticsData();
      setData(newData);
      setLastUpdated(new Date());
    } catch (error) {
      console.error('Failed to fetch analytics data:', error);
      setError('Analytics data could not be loaded. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleGeoDateRangeChange = async (range: { startDate: string; endDate: string }) => {
    setGeoDateRange(range);
    if (!range.startDate || !range.endDate) return;
    try {
      setGeoLoading(true);
      const filtered = await generateAnalyticsData(range);
      setData((previous) => (previous ? { ...previous, geoData: filtered.geoData } : filtered));
      setLastUpdated(new Date());
    } catch (error) {
      console.error('Failed to fetch geographic distribution:', error);
    } finally {
      setGeoLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(() => { fetchData(); }, 60000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    let mounted = true;
    const fetchEngagement = async () => {
      try {
        const next = await generateUserEngagement(engagementRange);
        if (mounted) setEngagement(next);
      } catch (err) {
        console.error('Failed to fetch engagement data:', err);
      }
    };
    fetchEngagement();
    return () => { mounted = false; };
  }, [engagementRange]);

  const filteredOverdue = useMemo(() => {
    const rows = data?.nonCompliantPets ?? [];
    return rows.filter((pet) => {
      if (complianceFilter.species !== 'all' && pet.species.toLowerCase() !== complianceFilter.species) return false;
      if (complianceFilter.location !== 'all' && !(pet.ownerName || '').toLowerCase().includes(complianceFilter.location)) return false;
      if (complianceFilter.overdue === '30+' && pet.daysOverdue < 30) return false;
      if (complianceFilter.overdue === '60+' && pet.daysOverdue < 60) return false;
      if (complianceFilter.overdue === '90+' && pet.daysOverdue < 90) return false;
      return true;
    });
  }, [data?.nonCompliantPets, complianceFilter]);

  const complianceSummary = useMemo(() => {
    const total = (data?.vaccinationData ?? []).reduce((acc, p) => acc + p.compliant + p.nonCompliant, 0);
    const compliant = (data?.vaccinationData ?? []).reduce((acc, p) => acc + p.compliant, 0);
    const overdue = filteredOverdue.length;
    const neverVaccinated = Math.max(0, (data?.nonCompliantPets ?? []).filter((p) => p.daysOverdue > 365).length);
    const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);
    return { totalPets: total, compliantPct: pct(compliant), overduePct: total ? Math.round((overdue / Math.max(total, 1)) * 100) : 0, neverVaccinatedPct: pct(neverVaccinated) };
  }, [data, filteredOverdue]);

  const exportCompliance = async (format: 'csv' | 'pdf') => {
    try {
      setComplianceExporting(format);
      setComplianceMessage(null);
      const params = new URLSearchParams({ format, ...complianceFilter });
      const res = await fetch(`/api/analytics/vaccinations/compliance/export?${params.toString()}`, { credentials: 'include' });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `vaccination-compliance.${format}`;
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
      setComplianceMessage(`Exported ${format.toUpperCase()} report.`);
    } catch (e) {
      setComplianceMessage('Could not export report. Please try again.');
    } finally {
      setComplianceExporting(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="min-h-screen bg-gray-50 p-8 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-900"></div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="min-h-screen bg-gray-50 p-8 flex items-center justify-center">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-sm border border-red-100 p-6 text-center">
          <h1 className="text-xl font-bold text-gray-900 mb-2">Unable to load analytics</h1>
          <p className="text-gray-700 mb-4">{error}</p>
          <button type="button" onClick={fetchData} className="inline-flex items-center gap-2 px-4 py-2 bg-blue-900 text-white rounded-lg hover:bg-blue-800 transition-colors">
            <RefreshCw className="w-4 h-4" /> Retry
          </button>
        </div>
      </div>
    );
  }

  if (!data) return null;

  return (
    <>
      <Head><title>Analytics Dashboard - PetChain</title></Head>
      <div className="min-h-screen bg-gray-50 p-4 sm:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto space-y-6">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Analytics Dashboard</h1>
              <p className="text-gray-500 mt-1">Real-time insights and platform performance metrics</p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-sm text-gray-500">Last updated: {lastUpdated.toLocaleTimeString()}</span>
              <button onClick={fetchData} className="p-2 text-gray-600 hover:text-blue-900 hover:bg-blue-50 rounded-full transition-colors" title="Refresh Data">
                <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button onClick={() => setExportPreviewOpen(true)} className="flex items-center gap-2 px-4 py-2 bg-blue-900 text-white rounded-lg hover:bg-blue-800 transition-colors shadow-sm">
                <Download className="w-4 h-4" /> Export Report
              </button>
            </div>
          </div>

          <AnalyticsExportPreview open={exportPreviewOpen} onClose={() => setExportPreviewOpen(false)} report={data} />

          {isAdmin && (
            <section className="bg-white/60 backdrop-blur-sm p-6 rounded-3xl shadow-lg border border-transparent" aria-labelledby="compliance-report-title">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h2 id="compliance-report-title" className="text-lg font-bold text-blue-700">Vaccination Compliance Report</h2>
                  <p className="text-sm text-gray-700">Clinic/admin view of overdue core vaccines. Filter and export.</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" disabled={complianceExporting !== null} onClick={() => exportCompliance('csv')} className="px-3 py-2 text-sm rounded-lg bg-blue-900 text-white disabled:opacity-60">{complianceExporting === 'csv' ? 'Exporting…' : 'Export CSV'}</button>
                  <button type="button" disabled={complianceExporting !== null} onClick={() => exportCompliance('pdf')} className="px-3 py-2 text-sm rounded-lg border border-blue-900 text-blue-900 disabled:opacity-60">{complianceExporting === 'pdf' ? 'Exporting…' : 'Export PDF'}</button>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                <div className="rounded-xl bg-white p-3 border border-gray-100"><p className="text-xs text-gray-600">Total pets</p><p className="text-xl font-bold text-gray-900">{complianceSummary.totalPets}</p></div>
                <div className="rounded-xl bg-white p-3 border border-gray-100"><p className="text-xs text-gray-600">Fully compliant</p><p className="text-xl font-bold text-green-700">{complianceSummary.compliantPct}%</p></div>
                <div className="rounded-xl bg-white p-3 border border-gray-100"><p className="text-xs text-gray-600">Overdue</p><p className="text-xl font-bold text-amber-700">{complianceSummary.overduePct}%</p></div>
                <div className="rounded-xl bg-white p-3 border border-gray-100"><p className="text-xs text-gray-600">Never vaccinated</p><p className="text-xl font-bold text-red-700">{complianceSummary.neverVaccinatedPct}%</p></div>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <label className="text-xs font-semibold text-gray-700">Pet species
                  <select value={complianceFilter.species} onChange={(e) => setComplianceFilter((s) => ({ ...s, species: e.target.value }))} className="mt-1 block w-full rounded-lg border border-gray-300 p-2 text-sm">
                    <option value="all">All species</option><option value="dog">Dog</option><option value="cat">Cat</option>
                  </select>
                </label>
                <label className="text-xs font-semibold text-gray-700">Owner/location
                  <input value={complianceFilter.location === 'all' ? '' : complianceFilter.location} onChange={(e) => setComplianceFilter((s) => ({ ...s, location: e.target.value.trim().toLowerCase() || 'all' }))} placeholder="Filter by owner/location" className="mt-1 block w-full rounded-lg border border-gray-300 p-2 text-sm" />
                </label>
                <label className="text-xs font-semibold text-gray-700">Overdue duration
                  <select value={complianceFilter.overdue} onChange={(e) => setComplianceFilter((s) => ({ ...s, overdue: e.target.value }))} className="mt-1 block w-full rounded-lg border border-gray-300 p-2 text-sm">
                    <option value="all">Any</option><option value="30+">30+ days</option><option value="60+">60+ days</option><option value="90+">90+ days</option>
                  </select>
                </label>
              </div>
              {complianceMessage && <p className="mt-3 text-sm text-gray-700" role="status">{complianceMessage}</p>}
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full border-collapse text-left text-sm">
                  <caption className="sr-only">Overdue vaccinations</caption>
                  <thead><tr>
                    <th className="border-b px-3 py-2 font-bold">Pet</th><th className="border-b px-3 py-2 font-bold">Species</th><th className="border-b px-3 py-2 font-bold">Owner</th><th className="border-b px-3 py-2 font-bold">Vaccine</th><th className="border-b px-3 py-2 font-bold">Due date</th><th className="border-b px-3 py-2 font-bold">Days overdue</th>
                  </tr></thead>
                  <tbody>
                    {filteredOverdue.length ? filteredOverdue.map((pet) => (
                      <tr key={pet.id} className="odd:bg-gray-50">
                        <th scope="row" className="border-b px-3 py-2 font-semibold">{pet.name}</th>
                        <td className="border-b px-3 py-2">{pet.species}</td>
                        <td className="border-b px-3 py-2">{pet.ownerName}</td>
                        <td className="border-b px-3 py-2">{pet.vaccineType}</td>
                        <td className="border-b px-3 py-2">{pet.dueDate}</td>
                        <td className="border-b px-3 py-2 text-red-700">{pet.daysOverdue}</td>
                      </tr>
                    )) : <tr><td colSpan={6} className="px-3 py-3 text-gray-700">No overdue vaccines for the selected filters.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100"><p className="text-sm font-medium text-gray-500">Total Users</p><p className="text-2xl font-bold text-gray-900 mt-2">12,345</p><span className="text-xs font-medium text-green-600 bg-green-50 px-2 py-1 rounded-full mt-2 inline-block">+12% vs last month</span></div>
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100"><p className="text-sm font-medium text-gray-500">Active Pets</p><p className="text-2xl font-bold text-gray-900 mt-2">8,432</p><span className="text-xs font-medium text-green-600 bg-green-50 px-2 py-1 rounded-full mt-2 inline-block">+5% vs last month</span></div>
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100"><p className="text-sm font-medium text-gray-500">Vaccination Rate</p><p className="text-2xl font-bold text-gray-900 mt-2">94.2%</p><span className="text-xs font-medium text-red-600 bg-red-50 px-2 py-1 rounded-full mt-2 inline-block">-1% vs last month</span></div>
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100"><p className="text-sm font-medium text-gray-500">Revenue (MTD)</p><p className="text-2xl font-bold text-gray-900 mt-2">$45.2k</p><span className="text-xs font-medium text-green-600 bg-green-50 px-2 py-1 rounded-full mt-2 inline-block">+8% vs last month</span></div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div>
              <div className="flex items-center justify-between gap-3 mb-2">
                <h2 className="text-sm font-semibold text-gray-700">User Engagement</h2>
                <label className="text-xs text-gray-600">
                  Range
                  <select value={engagementRange} onChange={(e) => setEngagementRange(e.target.value as EngagementRange)} className="ml-2 rounded-md border border-gray-300 bg-white px-2 py-1 text-xs text-gray-800">
                    {ENGAGEMENT_RANGE_OPTIONS.map((opt) => (<option key={opt.value} value={opt.value}>{opt.label}</option>))}
                  </select>
                </label>
              </div>
              {engagement ? <UserEngagementChart data={engagement} /> : <div className="h-64 bg-white/60 rounded-3xl animate-pulse" />}
            </div>
            <div>
              <PetHealthChart data={data.healthData} />
              <AccessibleDataTable caption="Pet health status distribution" columns={['Health status', 'Pets', 'Share']} rows={data.healthData.map((e) => [e.name, e.value, `${((e.value / Math.max(1, data.healthData.reduce((s, x) => s + x.value, 0))) * 100).toFixed(1)}%`])} />
            </div>
            <div>
              <VaccinationChart data={data.vaccinationData} breakdown={data.vaccinationBreakdown} nonCompliantPets={data.nonCompliantPets} />
            </div>
            <div>
              <GeoDistributionChart data={data.geoData} dateRange={geoDateRange} onDateRangeChange={handleGeoDateRangeChange} loading={geoLoading} />
              <AccessibleDataTable caption="Geographic distribution" columns={['Region', 'Active users', 'Pets']} rows={data.geoData.map((e) => [e.region, e.users, e.pets ?? 0])} />
            </div>
            {isAdmin && <div className="lg:col-span-2"><ApiUsageChart data={data.apiUsageData} endpointUsage={data.apiEndpointUsage} period={apiUsagePeriod} onPeriodChange={setApiUsagePeriod} /></div>}
            <div className="lg:col-span-2">
              <DataModeChart
                data={data.revenueData}
                dataKey="amount"
                label="Financial Report"
                color="#3b82f6"
                valuePrefix="$"
                emptyMessage="No financial data for the selected filters."
                tableColumns={[{ key: 'service', label: 'Service' }, { key: 'amount', label: 'Revenue (USD)', format: (v) => `$${Number(v).toLocaleString()}` }]}
                tableCaption="Revenue by service"
              />
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export const getServerSideProps: GetServerSideProps = async () => ({ props: {} });
export default AnalyticsPage;
