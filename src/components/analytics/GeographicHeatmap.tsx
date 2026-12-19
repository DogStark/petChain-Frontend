import React, { useMemo, useState } from 'react';
import { MapPin, Table2, BarChart3, Syringe, Stethoscope, PawPrint } from 'lucide-react';

export type HeatmapMetric = 'density' | 'compliance' | 'vetCoverage';

export interface RegionData {
  region: string;
  countryCode: string;
  /** Region centroid as percentage coords on the map canvas. */
  x: number;
  y: number;
  petDensity: number;
  vaccinationCompliance: number;
  vetCoverage: number;
  totalPets: number;
  overduePets: number;
  neverVaccinated: number;
}

const METRICS: { id: HeatmapMetric; label: string; unit: string; icon: React.ReactNode; format: (v: number) => string }[] = [
  { id: 'density', label: 'Pet Density', unit: 'pets', icon: <PawPrint className="w-3.5 h-3.5" />, format: v => `${v}` },
  { id: 'compliance', label: 'Vaccination Compliance', unit: '%', icon: <Syringe className="w-3.5 h-3.5" />, format: v => `${v}%` },
  { id: 'vetCoverage', label: 'Vet Coverage', unit: '%', icon: <Stethoscope className="w-3.5 h-3.5" />, format: v => `${v}%` },
];

const MOCK_REGIONS: RegionData[] = [
  { region: 'North America', countryCode: 'US', x: 22, y: 34, petDensity: 4500, vaccinationCompliance: 78, vetCoverage: 65, totalPets: 4500, overduePets: 990, neverVaccinated: 360 },
  { region: 'South America', countryCode: 'BR', x: 30, y: 66, petDensity: 1500, vaccinationCompliance: 54, vetCoverage: 41, totalPets: 1500, overduePets: 540, neverVaccinated: 150 },
  { region: 'Europe', countryCode: 'GB', x: 48, y: 30, petDensity: 3200, vaccinationCompliance: 85, vetCoverage: 72, totalPets: 3200, overduePets: 416, neverVaccinated: 64 },
  { region: 'Africa', countryCode: 'ZA', x: 52, y: 58, petDensity: 800, vaccinationCompliance: 38, vetCoverage: 22, totalPets: 800, overduePets: 416, neverVaccinated: 80 },
  { region: 'Asia', countryCode: 'IN', x: 68, y: 40, petDensity: 2800, vaccinationCompliance: 62, vetCoverage: 48, totalPets: 2800, overduePets: 896, neverVaccinated: 280 },
  { region: 'Oceania', countryCode: 'AU', x: 82, y: 70, petDensity: 900, vaccinationCompliance: 88, vetCoverage: 76, totalPets: 900, overduePets: 90, neverVaccinated: 18 },
];

function colorFor(value: number, metric: HeatmapMetric): string {
  const pct = metric === 'density' ? Math.min(value / 4500, 1) : value / 100;
  // Red (low) → amber → green (high) for all metrics: low values are the gap.
  if (pct >= 0.75) return '#16a34a';
  if (pct >= 0.5) return '#65a30d';
  if (pct >= 0.3) return '#d97706';
  return '#dc2626';
}

const GeographicHeatmap: React.FC = () => {
  const [metric, setMetric] = useState<HeatmapMetric>('compliance');
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const [showTable, setShowTable] = useState(false);

  const active = useMemo(() => MOCK_REGIONS.find(r => r.region === selectedRegion) ?? null, [selectedRegion]);
  const activeMeta = METRICS.find(m => m.id === metric)!;

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold text-gray-900 flex items-center gap-2">
            <MapPin className="w-5 h-5 text-indigo-600" /> Geographic Health Heatmap
          </h3>
          <p className="text-xs text-gray-500 mt-0.5">Regional pet density, vaccination compliance and vet coverage</p>
        </div>
        <button
          onClick={() => setShowTable(v => !v)}
          className="px-3 py-1.5 text-xs font-medium border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 flex items-center gap-1.5"
        >
          {showTable ? <BarChart3 className="w-3.5 h-3.5" /> : <Table2 className="w-3.5 h-3.5" />}
          {showTable ? 'Show Map' : 'Table View'}
        </button>
      </div>

      {/* Metric legend toggle */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Heatmap metric">
        {METRICS.map(m => (
          <button
            key={m.id}
            role="tab"
            aria-selected={metric === m.id}
            onClick={() => setMetric(m.id)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 border ${
              metric === m.id ? 'bg-indigo-50 border-indigo-300 text-indigo-700' : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
            }`}
          >
            {m.icon} {m.label}
          </button>
        ))}
      </div>

      {showTable ? (
        /* Accessible table fallback */
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-gray-50 text-xs font-semibold text-gray-500 uppercase">
                <th className="px-3 py-2 text-left">Region</th>
                <th className="px-3 py-2 text-right">Pet Density</th>
                <th className="px-3 py-2 text-right">Compliance %</th>
                <th className="px-3 py-2 text-right">Vet Coverage %</th>
                <th className="px-3 py-2 text-right">Total Pets</th>
                <th className="px-3 py-2 text-right">Overdue</th>
                <th className="px-3 py-2 text-right">Never Vaccinated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {MOCK_REGIONS.map(r => (
                <tr key={r.region} className="hover:bg-gray-50 cursor-pointer" onClick={() => setSelectedRegion(r.region)}>
                  <td className="px-3 py-2 font-medium text-gray-900">{r.region}</td>
                  <td className="px-3 py-2 text-right font-mono">{r.petDensity}</td>
                  <td className="px-3 py-2 text-right font-mono">{r.vaccinationCompliance}%</td>
                  <td className="px-3 py-2 text-right font-mono">{r.vetCoverage}%</td>
                  <td className="px-3 py-2 text-right font-mono">{r.totalPets}</td>
                  <td className="px-3 py-2 text-right font-mono text-amber-600">{r.overduePets}</td>
                  <td className="px-3 py-2 text-right font-mono text-red-600">{r.neverVaccinated}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative">
          {/* Map canvas: simplified world silhouette with positioned region bubbles */}
          <div className="relative w-full aspect-[16/9] bg-slate-50 rounded-lg border border-slate-200 overflow-hidden">
            <div className="absolute inset-0 opacity-30 bg-[radial-gradient(circle_at_30%_40%,#94a3b8_0,transparent_40%),radial-gradient(circle_at_70%_55%,#94a3b8_0,transparent_45%)]" />
            {MOCK_REGIONS.map(r => {
              const value = metric === 'density' ? r.petDensity : metric === 'compliance' ? r.vaccinationCompliance : r.vetCoverage;
              const selected = selectedRegion === r.region;
              return (
                <button
                  key={r.region}
                  onClick={() => setSelectedRegion(selected ? null : r.region)}
                  aria-label={`${r.region}: ${activeMeta.format(value)} ${activeMeta.unit}`}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-indigo-400 ${
                    selected ? 'border-indigo-700 scale-110 z-10' : 'border-white'
                  }`}
                  style={{
                    left: `${r.x}%`,
                    top: `${r.y}%`,
                    width: `${1.4 + (metric === 'density' ? r.petDensity / 1800 : r[metric] / 45)}rem`,
                    height: `${1.4 + (metric === 'density' ? r.petDensity / 1800 : r[metric] / 45)}rem`,
                    backgroundColor: colorFor(value, metric),
                  }}
                >
                  <span className="sr-only">{r.region}</span>
                </button>
              );
            })}
          </div>

          {/* Legend scale */}
          <div className="mt-3 flex items-center justify-between text-xs text-gray-500">
            <span>{metric === 'density' ? 'Low density' : 'Low'}</span>
            <div className="flex-1 mx-3 h-2 rounded-full bg-gradient-to-r from-red-500 via-amber-500 to-green-600" />
            <span>{metric === 'density' ? 'High density' : 'High'}</span>
          </div>

          {/* Region detail panel (click-to-zoom stats) */}
          {active && (
            <div className="mt-3 bg-indigo-50 border border-indigo-200 rounded-lg p-4 text-sm">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold text-indigo-900">{active.region}</h4>
                <button onClick={() => setSelectedRegion(null)} className="text-indigo-500 hover:text-indigo-700 text-xs">Clear</button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-2">
                <div>
                  <div className="text-indigo-600 text-xs">Pet Density</div>
                  <div className="font-mono font-semibold text-gray-900">{active.petDensity}</div>
                </div>
                <div>
                  <div className="text-indigo-600 text-xs">Vaccination Compliance</div>
                  <div className="font-mono font-semibold text-gray-900">{active.vaccinationCompliance}%</div>
                </div>
                <div>
                  <div className="text-indigo-600 text-xs">Vet Coverage</div>
                  <div className="font-mono font-semibold text-gray-900">{active.vetCoverage}%</div>
                </div>
                <div>
                  <div className="text-indigo-600 text-xs">Overdue / Never</div>
                  <div className="font-mono font-semibold text-gray-900">
                    {active.overduePets} / {active.neverVaccinated}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default GeographicHeatmap;
