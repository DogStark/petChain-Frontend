/** Standard paginated list response (#1653). */
export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  hasNextPage: boolean;
  nextCursor?: string | null;
}

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/** Accepts the paginated envelope, or a bare array from an older server. */
export function asPaginated<T>(body: unknown, page = 1, limit = DEFAULT_PAGE_SIZE): Paginated<T> {
  if (Array.isArray(body)) {
    return { data: body as T[], total: body.length, page: 1, limit: body.length || limit, hasNextPage: false };
  }
  const b = (body ?? {}) as Partial<Paginated<T>>;
  const data = Array.isArray(b.data) ? b.data : [];
  return {
    data,
    total: typeof b.total === 'number' ? b.total : data.length,
    page: typeof b.page === 'number' ? b.page : page,
    limit: typeof b.limit === 'number' ? b.limit : limit,
    hasNextPage: b.hasNextPage === true,
    nextCursor: b.nextCursor ?? null,
  };
}

/**
 * Walks every page of a paginated endpoint (for callers that genuinely need the
 * full list, e.g. exports). Stops after maxPages as a safety net.
 */
export async function fetchAllPages<T>(
  fetchPage: (page: number, limit: number) => Promise<Paginated<T>>,
  { limit = MAX_PAGE_SIZE, maxPages = 50 }: { limit?: number; maxPages?: number } = {},
): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const result = await fetchPage(page, limit);
    items.push(...result.data);
    if (!result.hasNextPage || result.data.length === 0) break;
  }
  return items;
}
