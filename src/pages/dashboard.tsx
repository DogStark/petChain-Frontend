import type { GetServerSideProps } from 'next';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import ProtectedRoute from '@/components/ProtectedRoute';
import QuickVisitModal from '@/components/Dashboard/QuickVisitModal';
import { SkeletonAvatar, SkeletonLine } from '@/components/Skeleton';
import DataFreshnessPanel from '@/components/DataFreshnessPanel';
import { useAuth, type User } from '@/contexts/AuthContext';
import { useTranslation } from '@/i18n';
import { medicalRecordsAPI } from '@/lib/api/medicalRecordsAPI';
import { petAPI } from '@/lib/api/petAPI';
import { userAPI } from '@/lib/api/userAPI';
import { formatNumber } from '@/utils/formatCurrency';
import PetSharingSummary from '@/components/Pets/PetSharingSummary';
import { useDataFreshness } from '@/hooks/useDataFreshness';

export default function DashboardPage() {
  const { user, logout, isLoading } = useAuth();

  const handleLogout = async () => {
    if (confirm('Are you sure you want to log out?')) {
      await logout();
    }
  };

  return (
    <ProtectedRoute>
      <div className="min-h-screen bg-gray-50">
        <nav className="bg-white shadow">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex justify-between h-16">
              <div className="flex items-center">
                <h1 className="text-xl font-semibold text-gray-900">PetChain Dashboard</h1>
              </div>
              <div className="flex items-center space-x-4">
                <Link href="/sessions" className="text-blue-600 hover:text-blue-500 font-medium">
                  Sessions
                </Link>
                <span className="text-gray-700">
                  {user ? `Welcome, ${user.firstName}!` : 'Welcome!'}
                </span>
                <button
                  onClick={handleLogout}
                  className="text-red-600 hover:text-red-500 font-medium"
                >
                  Logout
                </button>
              </div>
            </div>
          </div>
        </nav>

        {isLoading || !user ? <DashboardSkeleton /> : <DashboardContent user={user} />}
      </div>
    </ProtectedRoute>
  );
}

function DashboardContent({ user }: { user: User }) {
  const { language } = useTranslation();
  const [petCount, setPetCount] = useState<number | null>(null);
  const [pets, setPets] = useState<Array<{ id: string; name: string }>>([]);
  const [medicalRecordCount, setMedicalRecordCount] = useState<number | null>(null);
  const [medicalRecordCountError, setMedicalRecordCountError] = useState<string | null>(null);
  const [sessionCount, setSessionCount] = useState<number | null>(null);
  const [isQuickVisitOpen, setQuickVisitOpen] = useState(false);

  const refreshMedicalRecordCount = useCallback(async (petList: Array<{ id: string; name: string }>) => {
    try {
      const recordCounts = await Promise.all(
        petList.map((pet) => medicalRecordsAPI.getByPetId(pet.id).then((records) => records.length))
      );
      setMedicalRecordCount(recordCounts.reduce((a, b) => a + b, 0));
      setMedicalRecordCountError(null);
    } catch {
      setMedicalRecordCount(null);
      setMedicalRecordCountError('Medical record totals could not be refreshed.');
    }
  }, []);

  // Data freshness: first pet id (if any) drives per-pet probes
  const [firstPetId, setFirstPetId] = useState<string | undefined>(undefined);
  const { freshness, refresh, refreshAll } = useDataFreshness(firstPetId);
  const isAnyRefreshing = Object.values(freshness).some((f) => f.isRefreshing);

  useEffect(() => {
    let cancelled = false;

    petAPI
      .getUserPets()
      .then(async (pets) => {
        if (cancelled) return;
        setPetCount(pets.length);
        setPets(pets.map(({ id, name }) => ({ id, name })));
        if (pets.length > 0) {
          setFirstPetId(pets[0].id);
        }

        await refreshMedicalRecordCount(pets);
      })
      .catch(() => {
        if (!cancelled) {
          setPetCount(null);
          setPets([]);
          setMedicalRecordCount(null);
        }
      });

    userAPI
      .getAllSessions()
      .then((sessions) => {
        if (!cancelled) setSessionCount(sessions.filter((s) => s.isActive).length);
      })
      .catch(() => {
        if (!cancelled) setSessionCount(null);
      });

    return () => {
      cancelled = true;
    };
  }, [refreshMedicalRecordCount]);

  return (
    <div className="max-w-7xl mx-auto py-6 px-4 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-col gap-3 rounded-lg bg-white p-5 shadow sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-medium text-gray-900">Quick actions</h2>
          <p className="mt-1 text-sm text-gray-600">Record a vet visit without opening a pet profile.</p>
        </div>
        <button
          type="button"
          onClick={() => setQuickVisitOpen(true)}
          disabled={pets.length === 0}
          className="w-full rounded-md bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          Log a vet visit
        </button>
      </div>
      {medicalRecordCountError && <p role="alert" className="mb-4 text-sm text-red-700">{medicalRecordCountError}</p>}
      {isQuickVisitOpen && (
        <QuickVisitModal
          pets={pets}
          onClose={() => setQuickVisitOpen(false)}
          onSaved={() => refreshMedicalRecordCount(pets)}
        />
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <div className="bg-white overflow-hidden shadow rounded-lg">
          <div className="p-5">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <div className="w-8 h-8 bg-blue-500 rounded-full flex items-center justify-center">
                  <span className="text-white text-sm font-bold">🐕</span>
                </div>
              </div>
              <div className="ml-5 w-0 flex-1">
                <dl>
                  <dt className="text-sm font-medium text-gray-500 truncate">My Pets</dt>
                  <dd className="text-lg font-medium text-gray-900">
                    {petCount === null ? '—' : formatNumber(petCount, undefined, language)}
                  </dd>
                </dl>
              </div>
            </div>
          </div>
          <div className="bg-gray-50 px-5 py-3">
            <div className="text-sm">
              <Link href="/pets" className="font-medium text-blue-600 hover:text-blue-500">
                View all pets
              </Link>
            </div>
          </div>
        </div>

        <div className="bg-white overflow-hidden shadow rounded-lg">
          <div className="p-5">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <div className="w-8 h-8 bg-green-500 rounded-full flex items-center justify-center">
                  <span className="text-white text-sm font-bold">📋</span>
                </div>
              </div>
              <div className="ml-5 w-0 flex-1">
                <dl>
                  <dt className="text-sm font-medium text-gray-500 truncate">Medical Records</dt>
                  <dd className="text-lg font-medium text-gray-900">
                    {medicalRecordCount === null
                      ? '—'
                      : formatNumber(medicalRecordCount, undefined, language)}
                  </dd>
                </dl>
              </div>
            </div>
          </div>
          <div className="bg-gray-50 px-5 py-3">
            <div className="text-sm">
              <Link href="/medical-records" className="font-medium text-blue-600 hover:text-blue-500">
                View records
              </Link>
            </div>
          </div>
        </div>

        <div className="bg-white overflow-hidden shadow rounded-lg">
          <div className="p-5">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <div className="w-8 h-8 bg-purple-500 rounded-full flex items-center justify-center">
                  <span className="text-white text-sm font-bold">🔒</span>
                </div>
              </div>
              <div className="ml-5 w-0 flex-1">
                <dl>
                  <dt className="text-sm font-medium text-gray-500 truncate">Active Sessions</dt>
                  <dd className="text-lg font-medium text-gray-900">
                    {sessionCount === null ? '—' : formatNumber(sessionCount, undefined, language)}
                  </dd>
                </dl>
              </div>
            </div>
          </div>
          <div className="bg-gray-50 px-5 py-3">
            <div className="text-sm">
              <Link href="/sessions" className="font-medium text-blue-600 hover:text-blue-500">
                Manage sessions
              </Link>
            </div>
          </div>
        </div>
      </div>

      <PetSharingSummary pets={pets} />

      <div className="mt-8">
        <DataFreshnessPanel
          freshness={freshness}
          onRefresh={refresh}
          onRefreshAll={refreshAll}
          isAnyRefreshing={isAnyRefreshing}
        />
      </div>

      <div className="mt-8">
        <div className="bg-white shadow rounded-lg">
          <div className="px-6 py-4 border-b border-gray-200">
            <h2 className="text-lg font-medium text-gray-900">Account Information</h2>
          </div>
          <div className="px-6 py-4">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-sm font-medium text-gray-500">Email</dt>
                <dd className="mt-1 text-sm text-gray-900">{user.email}</dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-gray-500">Name</dt>
                <dd className="mt-1 text-sm text-gray-900">
                  {user.firstName} {user.lastName}
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-gray-500">Email Verified</dt>
                <dd className="mt-1 text-sm text-gray-900">
                  {user.emailVerified ? (
                    <span className="text-green-600">✓ Verified</span>
                  ) : (
                    <span className="text-red-600">⚠ Not verified</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-gray-500">Account Status</dt>
                <dd className="mt-1 text-sm text-gray-900">
                  {user.isActive ? (
                    <span className="text-green-600">Active</span>
                  ) : (
                    <span className="text-red-600">Inactive</span>
                  )}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div
      className="max-w-7xl mx-auto py-6 px-4 sm:px-6 lg:px-8"
      aria-busy="true"
      aria-label="Loading dashboard"
    >
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {[0, 1, 2].map((item) => (
          <div key={item} className="bg-white overflow-hidden shadow rounded-lg">
            <div className="p-5">
              <div className="flex items-center">
                <SkeletonAvatar size={32} />
                <div className="ml-5 w-0 flex-1 space-y-2">
                  <SkeletonLine width="60%" height="0.875rem" />
                  <SkeletonLine width="2rem" height="1.25rem" />
                </div>
              </div>
            </div>
            <div className="bg-gray-50 px-5 py-3">
              <SkeletonLine width="6rem" height="0.875rem" />
            </div>
          </div>
        ))}
      </div>

      <div className="mt-8">
        <div className="bg-white shadow rounded-lg">
          <div className="px-6 py-4 border-b border-gray-200">
            <SkeletonLine width="12rem" height="1.5rem" />
          </div>
          <div className="px-6 py-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[0, 1, 2, 3].map((item) => (
                <div key={item} className="space-y-2">
                  <SkeletonLine width="6rem" height="0.875rem" />
                  <SkeletonLine width="70%" height="1rem" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export const getServerSideProps: GetServerSideProps = async () => {
  return {
    props: {},
  };
};
