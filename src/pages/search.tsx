import { GetServerSideProps } from 'next';
import { useState, useRef } from 'react';
import type React from 'react';
import SearchBar, { SearchFilters } from '../components/SearchBar';
import SearchResults, { SearchEmptyState } from '../components/SearchResults';

export const dynamic = 'force-dynamic';

interface Pet {
  id: string;
  name: string;
  breed: string;
  species: string;
  age: number;
  location: string;
  status: string;
  owner?: {
    firstName: string;
    lastName: string;
  } | null;
}

interface Vet {
  id: string;
  name: string;
  specialty: string;
  clinicName: string;
  location: string;
  rating: number;
  yearsOfExperience: number;
}

interface MedicalRecord {
  id: string;
  condition: string;
  treatment: string;
  recordDate: string;
  vetName: string;
  pet?: {
    name: string;
    breed: string;
  } | null;
}

interface EmergencyService {
  id: string;
  name: string;
  serviceType: string;
  location: string;
  is24Hours: boolean;
  rating: number;
  phone: string;
}

interface SearchResultData {
  results: Pet[] | Vet[] | MedicalRecord[] | EmergencyService[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  searchTime: number;
  pets?: { results: Pet[]; total: number };
  vets?: { results: Vet[]; total: number };
  medicalRecords?: { results: MedicalRecord[]; total: number };
  emergencyServices?: { results: EmergencyService[]; total: number };
}

type SearchType = 'pets' | 'vets' | 'medical-records' | 'emergency-services' | 'global';

type RecordTypeFilter = 'all' | 'pets' | 'vets' | 'medical-records' | 'emergency-services';

interface RecordTypeFilterOption {
  value: RecordTypeFilter;
  label: string;
}

const RECORD_TYPE_FILTERS: RecordTypeFilterOption[] = [
  { value: 'all', label: 'All' },
  { value: 'pets', label: 'Pets' },
  { value: 'vets', label: 'Vets' },
  { value: 'medical-records', label: 'Medical Records' },
  { value: 'emergency-services', label: 'Emergency Services' },
];

export default function SearchPage() {
  const [searchType, setSearchType] = useState<SearchType>('global');
  const [searchResults, setSearchResults] = useState<SearchResultData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [currentQuery, setCurrentQuery] = useState('');
  const [currentFilters, setCurrentFilters] = useState<SearchFilters>({});
  const [recordTypeFilter, setRecordTypeFilter] = useState<RecordTypeFilter>('all');
  // Track the latest in-flight request so stale responses are discarded
  const abortControllerRef = useRef<AbortController | null>(null);

  const handleSearch = async (query: string, filters: SearchFilters, page = 1) => {
    // Cancel any previous in-flight request
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsLoading(true);
    setCurrentQuery(query);
    setCurrentFilters(filters);

    try {
      const params = new URLSearchParams({
        query: query || '',
        page: page.toString(),
        limit: '10',
        ...Object.entries(filters).reduce(
          (acc, [key, value]) => {
            if (value !== undefined && value !== null && value !== '') {
              acc[key] = value.toString();
            }
            return acc;
          },
          {} as Record<string, string>
        ),
      });

      const endpoint =
        searchType === 'global' ? '/api/v1/search/global' : `/api/v1/search/${searchType}`;

      const response = await fetch(`${endpoint}?${params}`, { signal: controller.signal });
      const data = await response.json();
      setSearchResults(data);
    } catch (error) {
      // Ignore abort errors — they are expected when a newer request supersedes this one
      if (error instanceof DOMException && error.name === 'AbortError') return;
      console.error('Search failed:', error);
      setSearchResults(null);
    } finally {
      // Only clear loading state if this controller is still the active one
      if (abortControllerRef.current === controller) {
        setIsLoading(false);
      }
    }
  };

  const handlePageChange = (page: number) => {
    handleSearch(currentQuery, currentFilters, page);
  };

  const getRecordTypeCount = (type: RecordTypeFilter): number => {
    if (!searchResults) return 0;
    switch (type) {
      case 'pets':
        return searchResults.pets?.total ?? 0;
      case 'vets':
        return searchResults.vets?.total ?? 0;
      case 'medical-records':
        return searchResults.medicalRecords?.total ?? 0;
      case 'emergency-services':
        return searchResults.emergencyServices?.total ?? 0;
      case 'all':
      default:
        return searchResults.total ?? 0;
    }
  };

  const renderRecordTypeFilters = () => {
    if (!searchResults) return null;

    return (
      <div
        role="group"
        aria-label="Filter results by record type"
        className="flex flex-wrap gap-2 mb-4"
      >
        {RECORD_TYPE_FILTERS.map((option) => {
          const isActive = recordTypeFilter === option.value;
          const count = getRecordTypeCount(option.value);
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={isActive}
              onClick={() => setRecordTypeFilter(option.value)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-full border transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 ${
                isActive
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
              }`}
            >
              <span>{option.label}</span>
              <span
                className={`px-1.5 py-0.5 text-xs rounded-full ${
                  isActive ? 'bg-blue-500 text-white' : 'bg-gray-100 text-gray-600'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>
    );
  };

  const renderPetCard = (pet: Pet) => (
    <div className="bg-white p-4 rounded-lg shadow hover:shadow-md transition-shadow border border-gray-200">
      <div className="flex justify-between items-start">
        <div>
          <h3 className="text-lg font-semibold text-gray-900">{pet.name}</h3>
          <p className="text-sm text-gray-600">
            {pet.breed} • {pet.species} • {pet.age} years old
          </p>
          <p className="text-sm text-gray-500 mt-1">📍 {pet.location}</p>
          {pet.owner && (
            <p className="text-xs text-gray-500 mt-1">
              Owner: {pet.owner.firstName} {pet.owner.lastName}
            </p>
          )}
        </div>
        <span
          className={`px-3 py-1 text-xs font-semibold rounded-full ${
            pet.status === 'active'
              ? 'bg-green-100 text-green-800'
              : pet.status === 'missing'
                ? 'bg-red-100 text-red-800'
                : 'bg-gray-100 text-gray-800'
          }`}
        >
          {pet.status}
        </span>
      </div>
    </div>
  );

  const renderVetCard = (vet: Vet) => (
    <div className="bg-white p-4 rounded-lg shadow hover:shadow-md transition-shadow border border-gray-200">
      <div className="flex justify-between items-start">
        <div>
          <h3 className="text-lg font-semibold text-gray-900">{vet.name}</h3>
          <p className="text-sm text-gray-600">{vet.specialty}</p>
          <p className="text-sm text-gray-500 mt-1">🏥 {vet.clinicName}</p>
          <p className="text-sm text-gray-500">📍 {vet.location}</p>
          <p className="text-xs text-gray-500 mt-1">{vet.yearsOfExperience} years experience</p>
        </div>
        <div className="text-right">
          <div className="flex items-center gap-1">
            <span className="text-yellow-500">⭐</span>
            <span className="font-semibold">{vet.rating.toFixed(1)}</span>
          </div>
        </div>
      </div>
    </div>
  );

  const renderMedicalRecordCard = (record: MedicalRecord) => (
    <div className="bg-white p-4 rounded-lg shadow hover:shadow-md transition-shadow border border-gray-200">
      <div>
        <div className="flex justify-between items-start mb-2">
          <h3 className="text-lg font-semibold text-gray-900">{record.condition}</h3>
          <span className="text-xs text-gray-500">
            {new Date(record.recordDate).toLocaleDateString()}
          </span>
        </div>
        <p className="text-sm text-gray-600 mb-2">Treatment: {record.treatment}</p>
        {record.pet && (
          <p className="text-sm text-gray-500">
            Pet: {record.pet.name} ({record.pet.breed})
          </p>
        )}
        <p className="text-xs text-gray-500 mt-1">Vet: {record.vetName}</p>
      </div>
    </div>
  );

  const renderEmergencyServiceCard = (service: EmergencyService) => (
    <div className="bg-white p-4 rounded-lg shadow hover:shadow-md transition-shadow border border-gray-200">
      <div className="flex justify-between items-start">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-semibold text-gray-900">{service.name}</h3>
            {service.is24Hours && (
              <span className="px-2 py-0.5 text-xs font-semibold bg-blue-100 text-blue-800 rounded-full">
                24/7
              </span>
            )}
          </div>
          <p className="text-sm text-gray-600">{service.serviceType}</p>
          <p className="text-sm text-gray-500 mt-1">📍 {service.location}</p>
          <p className="text-sm text-gray-600 mt-1">📞 {service.phone}</p>
        </div>
        <div className="text-right">
          <div className="flex items-center gap-1">
            <span className="text-yellow-500">⭐</span>
            <span className="font-semibold">{service.rating.toFixed(1)}</span>
          </div>
        </div>
      </div>
    </div>
  );

  const renderGlobalResults = () => {
    if (!searchResults) return null;

    const hasResults =
      (searchResults.pets?.results?.length ?? 0) > 0 ||
      (searchResults.vets?.results?.length ?? 0) > 0 ||
      (searchResults.medicalRecords?.results?.length ?? 0) > 0 ||
      (searchResults.emergencyServices?.results?.length ?? 0) > 0;

    if (!hasResults) {
      return <SearchEmptyState query={currentQuery} />;
    }

    const showPets = recordTypeFilter === 'all' || recordTypeFilter === 'pets';
    const showVets = recordTypeFilter === 'all' || recordTypeFilter === 'vets';
    const showMedicalRecords =
      recordTypeFilter === 'all' || recordTypeFilter === 'medical-records';
    const showEmergencyServices =
      recordTypeFilter === 'all' || recordTypeFilter === 'emergency-services';

    return (
      <div className="space-y-6">
        {renderRecordTypeFilters()}
        {showPets && (searchResults.pets?.results?.length ?? 0) > 0 && (
          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">
              Pets ({searchResults.pets?.total ?? 0})
            </h2>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {searchResults.pets?.results.map(renderPetCard)}
            </div>
          </section>
        )}
        {showVets && (searchResults.vets?.results?.length ?? 0) > 0 && (
          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">
              Vets ({searchResults.vets?.total ?? 0})
            </h2>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {searchResults.vets?.results.map(renderVetCard)}
            </div>
          </section>
        )}
        {showMedicalRecords && (searchResults.medicalRecords?.results?.length ?? 0) > 0 && (
          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">
              Medical Records ({searchResults.medicalRecords?.total ?? 0})
            </h2>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {searchResults.medicalRecords?.results.map(renderMedicalRecordCard)}
            </div>
          </section>
        )}
        {showEmergencyServices &&
          (searchResults.emergencyServices?.results?.length ?? 0) > 0 && (
            <section>
              <h2 className="text-xl font-semibold text-gray-900 mb-3">
                Emergency Services ({searchResults.emergencyServices?.total ?? 0})
              </h2>
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {searchResults.emergencyServices?.results.map(renderEmergencyServiceCard)}
              </div>
            </section>
          )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Search</h1>
          <p className="text-gray-600">
            Find pets, vets, medical records, and emergency services
          </p>
        </div>

        <SearchBar
          onSearch={handleSearch}
          searchType={searchType}
          onSearchTypeChange={setSearchType}
          isLoading={isLoading}
        />

        <div className="mt-8">
          {isLoading && (
            <div className="text-center py-12">
              <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
              <p className="mt-2 text-gray-600">Searching...</p>
            </div>
          )}

          {!isLoading && searchResults && (
            <>
              {searchType === 'global' ? (
                renderGlobalResults()
              ) : (
                <SearchResults
                  results={searchResults.results}
                  total={searchResults.total}
                  page={searchResults.page}
                  limit={searchResults.limit}
                  totalPages={searchResults.totalPages}
                  searchTime={searchResults.searchTime}
                  searchType={searchType}
                  query={currentQuery}
                  onPageChange={handlePageChange}
                />
              )}
            </>
          )}

          {!isLoading && !searchResults && (
            <div className="text-center py-12 text-gray-500">
              Enter a search term to find pets, vets, medical records, and emergency services
            </div>
          )}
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
