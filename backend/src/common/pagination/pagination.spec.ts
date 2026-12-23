import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, encodeCursor, normalizePagination, toPaginated } from './pagination';

describe('pagination (#1653)', () => {
  it('defaults to page 1 with 20 items and caps the page size at 100', () => {
    expect(normalizePagination({})).toEqual({ page: 1, limit: DEFAULT_PAGE_SIZE, skip: 0 });
    expect(DEFAULT_PAGE_SIZE).toBe(20);
    expect(normalizePagination({ page: '3', limit: '500' })).toEqual({ page: 3, limit: MAX_PAGE_SIZE, skip: 200 });
    expect(normalizePagination({ page: -2, limit: 0 })).toEqual({ page: 1, limit: 20, skip: 0 });
  });

  it('builds the envelope with hasNextPage', () => {
    const first = toPaginated(['a', 'b'], 5, normalizePagination({ page: 1, limit: 2 }));
    expect(first).toEqual(expect.objectContaining({ data: ['a', 'b'], total: 5, page: 1, limit: 2, hasNextPage: true }));
    const last = toPaginated(['e'], 5, normalizePagination({ page: 3, limit: 2 }));
    expect(last.hasNextPage).toBe(false);
    expect(last.nextCursor).toBeNull();
  });

  it('supports cursor-based paging with ?after=', () => {
    const first = toPaginated(['a', 'b'], 5, normalizePagination({ limit: 2 }));
    expect(first.nextCursor).toBe(encodeCursor(2));
    expect(normalizePagination({ after: first.nextCursor!, limit: 2 })).toEqual({ page: 2, limit: 2, skip: 2 });
    expect(normalizePagination({ after: 'not-a-cursor', page: 2, limit: 2 }).skip).toBe(2);
  });
});
