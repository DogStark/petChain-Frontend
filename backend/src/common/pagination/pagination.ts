import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

/** Shared list pagination (#1653): default page size 20, max 100. */
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export class PaginationQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  @IsOptional()
  limit?: number;

  /** Optional opaque cursor (from a previous response's nextCursor). */
  @IsString()
  @IsOptional()
  after?: string;
}

/** Standard list response envelope. */
export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  hasNextPage: boolean;
  nextCursor?: string | null;
}

export interface PageWindow {
  page: number;
  limit: number;
  skip: number;
}

/**
 * Normalises page/limit query values: page >= 1, limit defaults to 20 and is
 * capped at 100. An `after` cursor (issued as nextCursor) overrides page.
 */
export function normalizePagination(query: { page?: number | string; limit?: number | string; after?: string } = {}): PageWindow {
  const rawLimit = Number(query.limit);
  const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(Math.floor(rawLimit), MAX_PAGE_SIZE) : DEFAULT_PAGE_SIZE;
  const cursorOffset = decodeCursor(query.after);
  if (cursorOffset !== null) {
    return { page: Math.floor(cursorOffset / limit) + 1, limit, skip: cursorOffset };
  }
  const rawPage = Number(query.page);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  return { page, limit, skip: (page - 1) * limit };
}

export function toPaginated<T>(data: T[], total: number, window: PageWindow): Paginated<T> {
  const hasNextPage = window.skip + data.length < total;
  return {
    data,
    total,
    page: window.page,
    limit: window.limit,
    hasNextPage,
    nextCursor: hasNextPage ? encodeCursor(window.skip + data.length) : null,
  };
}

export function encodeCursor(offset: number): string {
  return Buffer.from(`o:${offset}`, 'utf8').toString('base64url');
}

export function decodeCursor(cursor?: string): number | null {
  if (!cursor) return null;
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const match = /^o:(\d+)$/.exec(raw);
    return match ? Number(match[1]) : null;
  } catch {
    return null;
  }
}
