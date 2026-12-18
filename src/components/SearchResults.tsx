export function SearchEmptyState({ message = 'No results found' }: { message?: string }) {
  return (
    <div className="text-center py-12">
      <svg
        className="mx-auto h-12 w-12 text-gray-400"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
        />
      </svg>
      <h3 className="mt-2 text-lg font-medium text-gray-900">{message}</h3>
      <p className="mt-1 text-sm text-gray-500">Try adjusting your search or filters</p>
    </div>
  );
}

export interface SearchFilterOption {
  value: string;
  label: string;
  count: number;
}

interface SearchResultsProps<T = unknown> {
  results: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  searchTime: number;
  isLoading?: boolean;
  onPageChange: (page: number) => void;
  renderItem: (item: T) => React.ReactNode;
  emptyMessage?: string;
  filterOptions?: SearchFilterOption[];
  activeFilter?: string;
  onFilterChange?: (value: string) => void;
}

export default function SearchResults<T = unknown>({
  results,
  total,
  page,
  limit,
  totalPages,
  searchTime,
  isLoading = false,
  onPageChange,
  renderItem,
  emptyMessage = 'No results found',
  filterOptions,
  activeFilter,
  onFilterChange,
}: SearchResultsProps<T>) {
  if (isLoading) {
    return (
      <div className="flex justify-center items-center py-12">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!results || results.length === 0) {
    return <SearchEmptyState message={emptyMessage} />;
  }

  return (
    <div className="space-y-4">
      {/* Filter Chips */}
      {filterOptions && filterOptions.length > 0 && onFilterChange && (
        <div
          role="group"
          aria-label="Filter results by record type"
          className="flex flex-wrap gap-2"
        >
          {filterOptions.map((option) => {
            const isActive = activeFilter === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => onFilterChange(option.value)}
                aria-pressed={isActive}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-full border transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 ${
                  isActive
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                }`}
              >
                <span>{option.label}</span>
                <span
                  className={`text-xs rounded-full px-1.5 py-0.5 ${
                    isActive ? 'bg-blue-500 text-white' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {option.count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Results Header */}
      <div className="flex justify-between items-center text-sm text-gray-600 pb-2 border-b">
        <span>
          Showing {(page - 1) * limit + 1}-{Math.min(page * limit, total)} of {total} results
        </span>
        <span className="text-xs">Search completed in {searchTime}ms</span>
      </div>

      {/* Results List */}
      <div className="space-y-3">
        {results.map((item, index) => (
          <div key={index}>{renderItem(item)}</div>
        ))}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex justify-center items-center gap-2 pt-6">
          <button
            onClick={() => onPageChange(page - 1)}
            disabled={page === 1}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Previous
          </button>

          <div className="flex gap-1">
            {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
              let pageNumber;
              if (totalPages <= 5) {
                pageNumber = i + 1;
              } else if (page <= 3) {
                pageNumber = i + 1;
              } else if (page >= totalPages - 2) {
                pageNumber = totalPages - 4 + i;
              } else {
                pageNumber = page - 2 + i;
              }

              return (
                <button
                  key={i}
                  onClick={() => onPageChange(pageNumber)}
                  className={`px-4 py-2 text-sm font-medium rounded-lg ${
                    pageNumber === page
                      ? 'bg-blue-600 text-white'
                      : 'text-gray-700 bg-white border border-gray-300 hover:bg-gray-50'
                  }`}
                >
                  {pageNumber}
                </button>
              );
            })}
          </div>

          <button
            onClick={() => onPageChange(page + 1)}
            disabled={page === totalPages}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
