import { Injectable } from '@nestjs/common';

export interface ActivityLogEntry {
  id: string;
  eventType: string;
  actorType: 'user' | 'system';
  actorId?: string;
  resourceType?: string;
  resourceId?: string;
  message?: string;
  createdAt: Date;
}

export interface ActivityLogQuery {
  cursor?: string;
  limit?: number;
  eventType?: string;
  actorType?: 'user' | 'system';
  actorId?: string;
  resourceType?: string;
  resourceId?: string;
  from?: string;
  to?: string;
  search?: string;
}

export interface ActivityLogPage {
  items: ActivityLogEntry[];
  nextCursor: string | null;
  hasMore: boolean;
}

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

@Injectable()
export class ActivityLogService {
  private readonly entries: ActivityLogEntry[] = [];

  async findPage(query: ActivityLogQuery = {}): Promise<ActivityLogPage> {
    const limit = Math.min(
      Math.max(1, query.limit ?? DEFAULT_PAGE_SIZE),
      MAX_PAGE_SIZE,
    );

    const filtered = this.entries
      .filter((entry) => this.matchesFilters(entry, query))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    let startIndex = 0;
    if (query.cursor) {
      const cursorIndex = filtered.findIndex((entry) => entry.id === query.cursor);
      startIndex = cursorIndex >= 0 ? cursorIndex + 1 : filtered.length;
    }

    const items = filtered.slice(startIndex, startIndex + limit);
    const hasMore = startIndex + limit < filtered.length;
    const nextCursor = hasMore && items.length > 0 ? items[items.length - 1].id : null;

    return { items, nextCursor, hasMore };
  }

  async exportCsv(query: ActivityLogQuery = {}): Promise<string> {
    const filtered = this.entries
      .filter((entry) => this.matchesFilters(entry, query))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const headers = [
      'id',
      'eventType',
      'actorType',
      'actorId',
      'resourceType',
      'resourceId',
      'message',
      'createdAt',
    ];

    const rows = filtered.map((entry) =>
      [
        entry.id,
        entry.eventType,
        entry.actorType,
        entry.actorId ?? '',
        entry.resourceType ?? '',
        entry.resourceId ?? '',
        entry.message ?? '',
        entry.createdAt.toISOString(),
      ]
        .map((value) => this.escapeCsv(value))
        .join(','),
    );

    return [headers.join(','), ...rows].join('\n');
  }

  private matchesFilters(entry: ActivityLogEntry, query: ActivityLogQuery): boolean {
    if (query.eventType && entry.eventType !== query.eventType) {
      return false;
    }

    if (query.actorType && entry.actorType !== query.actorType) {
      return false;
    }

    if (query.actorId && entry.actorId !== query.actorId) {
      return false;
    }

    if (query.resourceType && entry.resourceType !== query.resourceType) {
      return false;
    }

    if (query.resourceId && entry.resourceId !== query.resourceId) {
      return false;
    }

    if (query.from) {
      const from = new Date(query.from);
      if (!Number.isNaN(from.getTime()) && entry.createdAt < from) {
        return false;
      }
    }

    if (query.to) {
      const to = new Date(query.to);
      if (!Number.isNaN(to.getTime()) && entry.createdAt > to) {
        return false;
      }
    }

    if (query.search) {
      const keyword = query.search.trim().toLowerCase();
      if (keyword) {
        const haystack = [
          entry.eventType,
          entry.actorId,
          entry.resourceType,
          entry.resourceId,
          entry.message,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        if (!haystack.includes(keyword)) {
          return false;
        }
      }
    }

    return true;
  }

  private escapeCsv(value: string): string {
    if (/[",\n\r]/.test(value)) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
  }
}
