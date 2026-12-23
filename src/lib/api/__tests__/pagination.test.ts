import { asPaginated, fetchAllPages, type Paginated } from '../pagination';

describe('pagination helpers (#1653)', () => {
  it('reads the paginated envelope', () => {
    expect(asPaginated({ data: [1, 2], total: 5, page: 1, limit: 2, hasNextPage: true })).toEqual(
      expect.objectContaining({ data: [1, 2], total: 5, page: 1, limit: 2, hasNextPage: true }),
    );
  });

  it('accepts a bare array from an older server as a single page', () => {
    expect(asPaginated([1, 2, 3])).toEqual(expect.objectContaining({ data: [1, 2, 3], total: 3, hasNextPage: false }));
  });

  it('fetches every page until hasNextPage is false', async () => {
    const pages: Record<number, Paginated<number>> = {
      1: { data: [1, 2], total: 5, page: 1, limit: 2, hasNextPage: true },
      2: { data: [3, 4], total: 5, page: 2, limit: 2, hasNextPage: true },
      3: { data: [5], total: 5, page: 3, limit: 2, hasNextPage: false },
    };
    const fetchPage = jest.fn(async (page: number) => pages[page]);

    await expect(fetchAllPages(fetchPage, { limit: 2 })).resolves.toEqual([1, 2, 3, 4, 5]);
    expect(fetchPage).toHaveBeenCalledTimes(3);
    expect(fetchPage).toHaveBeenLastCalledWith(3, 2);
  });
});
