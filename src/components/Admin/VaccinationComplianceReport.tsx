import React, { useState } from 'react';
import { ShieldAlert, Download, FileSpreadsheet, FileText, Filter, CheckCircle2, AlertTriangle, XCircle, Users } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

/** Roles that may view this report: platform admins and clinic-side staff. */
const REPORT_ROLES = ['admin', 'moderator', 'vet', 'veterinarian', 'vetstaff', 'clinic_staff'];

interface ComplianceRecord {
    id: string;
    petName: string;
    species: string;
    ownerName: string;
    location: string;
    vaccineType: 'Rabies' | 'DHPP' | 'Bordetella' | 'FVRCP';
    lastVaccinated: string;
    overdueDays: number;
    status: 'compliant' | 'overdue' | 'never';
}

const MOCK_RECORDS: ComplianceRecord[] = [
    { id: '1', petName: 'Max', species: 'Dog', ownerName: 'Alice Smith', location: 'New York, NY', vaccineType: 'Rabies', lastVaccinated: '2024-01-10', overdueDays: 140, status: 'overdue' },
    { id: '2', petName: 'Bella', species: 'Cat', ownerName: 'Bob Jones', location: 'Austin, TX', vaccineType: 'FVRCP', lastVaccinated: '2023-05-15', overdueDays: 370, status: 'overdue' },
    { id: '3', petName: 'Charlie', species: 'Dog', ownerName: 'Carol White', location: 'Seattle, WA', vaccineType: 'DHPP', lastVaccinated: '', overdueDays: 0, status: 'never' },
    { id: '4', petName: 'Luna', species: 'Cat', ownerName: 'David Brown', location: 'New York, NY', vaccineType: 'Rabies', lastVaccinated: '2025-01-01', overdueDays: 0, status: 'compliant' },
    { id: '5', petName: 'Rocky', species: 'Dog', ownerName: 'Eva Green', location: 'Chicago, IL', vaccineType: 'Bordetella', lastVaccinated: '2024-06-20', overdueDays: 30, status: 'overdue' },
];

export default function VaccinationComplianceReport() {
    const { user } = useAuth();
    const [speciesFilter, setSpeciesFilter] = useState<string>('all');
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [locationFilter, setLocationFilter] = useState<string>('all');
    const [overdueFilter, setOverdueFilter] = useState<string>('all');
    const [searchTerm, setSearchTerm] = useState<string>('');

    const locations = Array.from(new Set(MOCK_RECORDS.map(r => r.location))).sort();

    const filteredRecords = MOCK_RECORDS.filter(record => {
        if (speciesFilter !== 'all' && record.species.toLowerCase() !== speciesFilter.toLowerCase()) return false;
        if (statusFilter !== 'all' && record.status !== statusFilter) return false;
        if (locationFilter !== 'all' && record.location !== locationFilter) return false;
        if (overdueFilter !== 'all' && record.overdueDays < Number(overdueFilter)) return false;
        if (searchTerm && !record.petName.toLowerCase().includes(searchTerm.toLowerCase()) && !record.ownerName.toLowerCase().includes(searchTerm.toLowerCase())) return false;
        return true;
    });

    const totalPets = MOCK_RECORDS.length;
    const compliantCount = MOCK_RECORDS.filter(r => r.status === 'compliant').length;
    const overdueCount = MOCK_RECORDS.filter(r => r.status === 'overdue').length;
    const neverCount = MOCK_RECORDS.filter(r => r.status === 'never').length;

    const compliantPct = Math.round((compliantCount / totalPets) * 100);
    const overduePct = Math.round((overdueCount / totalPets) * 100);
    const neverPct = Math.round((neverCount / totalPets) * 100);

    const exportCSV = () => {
        const headers = ['Pet Name,Species,Owner,Location,Vaccine,Last Vaccinated,Overdue Days,Status\n'];
        const rows = filteredRecords.map(r => `${r.petName},${r.species},"${r.ownerName}","${r.location}",${r.vaccineType},${r.lastVaccinated || 'N/A'},${r.overdueDays},${r.status}\n`);
        const blob = new Blob([...headers, ...rows], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'vaccination-compliance-report.csv';
        a.click();
    };

    const exportPDF = () => {
        window.print();
    };

    const role = String(user?.role ?? '').toLowerCase();
    if (!REPORT_ROLES.includes(role)) {
        return (
            <div className="bg-white rounded-xl border border-gray-200 p-8 text-center">
                <ShieldAlert className="w-8 h-8 text-amber-500 mx-auto mb-3" />
                <h2 className="text-lg font-semibold text-gray-900">Restricted report</h2>
                <p className="text-sm text-gray-600 mt-1">
                    The vaccination compliance report is available to clinic administrators and platform admins only.
                </p>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                    <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
                        <ShieldAlert className="w-7 h-7 text-indigo-600" />
                        Vaccination Compliance Report
                    </h2>
                    <p className="text-gray-600 text-sm mt-1">Track core vaccine compliance and overdue records for public health audit.</p>
                </div>
                <div className="flex gap-2">
                    <button onClick={exportCSV} className="px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 flex items-center gap-2 text-sm font-medium shadow-sm">
                        <FileSpreadsheet className="w-4 h-4 text-green-600" /> Export CSV
                    </button>
                    <button onClick={exportPDF} className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 flex items-center gap-2 text-sm font-medium shadow-sm">
                        <FileText className="w-4 h-4" /> Export PDF / Print
                    </button>
                </div>
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                    <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-gray-500">Total Registered Pets</span>
                        <Users className="w-5 h-5 text-indigo-500" />
                    </div>
                    <div className="mt-2 text-3xl font-bold text-gray-900">{totalPets}</div>
                    <div className="text-xs text-gray-500 mt-1">Active clinic roster</div>
                </div>
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                    <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-gray-500">Fully Compliant</span>
                        <CheckCircle2 className="w-5 h-5 text-green-500" />
                    </div>
                    <div className="mt-2 text-3xl font-bold text-green-600">{compliantPct}%</div>
                    <div className="text-xs text-gray-500 mt-1">{compliantCount} pets up to date</div>
                </div>
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                    <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-gray-500">Overdue for Vaccine</span>
                        <AlertTriangle className="w-5 h-5 text-amber-500" />
                    </div>
                    <div className="mt-2 text-3xl font-bold text-amber-600">{overduePct}%</div>
                    <div className="text-xs text-gray-500 mt-1">{overdueCount} pets overdue</div>
                </div>
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                    <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-gray-500">Never Vaccinated</span>
                        <XCircle className="w-5 h-5 text-red-500" />
                    </div>
                    <div className="mt-2 text-3xl font-bold text-red-600">{neverPct}%</div>
                    <div className="text-xs text-gray-500 mt-1">{neverCount} pets unimmunized</div>
                </div>
            </div>

            {/* Filters */}
            <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm flex flex-wrap gap-4 items-center justify-between">
                <div className="flex flex-wrap gap-3 items-center">
                    <div className="flex items-center gap-2">
                        <Filter className="w-4 h-4 text-gray-400" />
                        <span className="text-sm font-medium text-gray-700">Filters:</span>
                    </div>
                    <select value={speciesFilter} onChange={e => setSpeciesFilter(e.target.value)} className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm bg-white text-gray-700">
                        <option value="all">All Species</option>
                        <option value="dog">Dog</option>
                        <option value="cat">Cat</option>
                    </select>
                    <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm bg-white text-gray-700">
                        <option value="all">All Statuses</option>
                        <option value="compliant">Compliant</option>
                        <option value="overdue">Overdue</option>
                        <option value="never">Never Vaccinated</option>
                    </select>
                    <select
                        value={locationFilter}
                        onChange={e => setLocationFilter(e.target.value)}
                        aria-label="Filter by owner location"
                        className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm bg-white text-gray-700"
                    >
                        <option value="all">All Locations</option>
                        {locations.map(loc => (
                            <option key={loc} value={loc}>{loc}</option>
                        ))}
                    </select>
                    <select
                        value={overdueFilter}
                        onChange={e => setOverdueFilter(e.target.value)}
                        aria-label="Filter by overdue duration"
                        className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm bg-white text-gray-700"
                    >
                        <option value="all">Any Overdue Duration</option>
                        <option value="30">Overdue 30+ days</option>
                        <option value="90">Overdue 90+ days</option>
                        <option value="180">Overdue 180+ days</option>
                    </select>
                </div>
                <div>
                    <input
                        type="text"
                        placeholder="Search pet or owner..."
                        value={searchTerm}
                        onChange={e => setSearchTerm(e.target.value)}
                        className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm text-gray-700 w-64"
                    />
                </div>
            </div>

            {/* Table */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-gray-50 border-b border-gray-200 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                                <th className="px-6 py-3">Pet / Species</th>
                                <th className="px-6 py-3">Owner & Location</th>
                                <th className="px-6 py-3">Core Vaccine</th>
                                <th className="px-6 py-3">Last Vaccinated</th>
                                <th className="px-6 py-3">Overdue Duration</th>
                                <th className="px-6 py-3">Status</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-200 text-sm">
                            {filteredRecords.map(record => (
                                <tr key={record.id} className="hover:bg-gray-50 transition-colors">
                                    <td className="px-6 py-4">
                                        <div className="font-semibold text-gray-900">{record.petName}</div>
                                        <div className="text-xs text-gray-500">{record.species}</div>
                                    </td>
                                    <td className="px-6 py-4">
                                        <div className="text-gray-900">{record.ownerName}</div>
                                        <div className="text-xs text-gray-500">{record.location}</div>
                                    </td>
                                    <td className="px-6 py-4 font-medium text-gray-800">{record.vaccineType}</td>
                                    <td className="px-6 py-4 text-gray-600">{record.lastVaccinated || 'Never'}</td>
                                    <td className="px-6 py-4">
                                        {record.overdueDays > 0 ? (
                                            <span className="text-amber-600 font-medium">{record.overdueDays} days overdue</span>
                                        ) : (
                                            <span className="text-gray-400">N/A</span>
                                        )}
                                    </td>
                                    <td className="px-6 py-4">
                                        {record.status === 'compliant' && (
                                            <span className="px-2.5 py-1 text-xs font-semibold bg-green-100 text-green-800 rounded-full">Compliant</span>
                                        )}
                                        {record.status === 'overdue' && (
                                            <span className="px-2.5 py-1 text-xs font-semibold bg-amber-100 text-amber-800 rounded-full">Overdue</span>
                                        )}
                                        {record.status === 'never' && (
                                            <span className="px-2.5 py-1 text-xs font-semibold bg-red-100 text-red-800 rounded-full">Never Vaccinated</span>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
