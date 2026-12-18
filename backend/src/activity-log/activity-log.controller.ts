import { Controller, Get, Query, Res, BadRequestException } from '@nestjs/common';
import { Response } from 'express';
import { ActivityLogService } from './activity-log.service';

export interface ActivityLogQuery {
  cursor?: string;
  limit?: string;
  eventType?: string;
  actorType?: 'user' | 'system';
  actorId?: string;
  resourceType?: string;
  resourceId?: string;
  from?: string;
  to?: string;
  search?: string;
  format?: 'csv';
}

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;

@Controller('activity-log')
export class ActivityLogController {
  constructor(private readonly activityLogService: ActivityLogService) {}

  @Get()
  async list(@Query() query: ActivityLogQuery, @Res({ passthrough: true }) res: Response) {
    const limit = this.parseLimit(query.limit);
    const filters = this.buildFilters(query);

    const result = await this.activityLogService.findPaginated({
      cursor: query.cursor,
      limit,
      ...filters,
    });

    if (query.format === 'csv') {
      const csv = this.toCsv(result.items);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="activity-log.csv"');
      return csv;
    }

    return {
      items: result.items,
      nextCursor: result.nextCursor ?? null,
      hasMore: Boolean(result.nextCursor),
      limit,
    };
  }

  private parseLimit(raw?: string): number {
    if (!raw) return DEFAULT_LIMIT;
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed) || parsed < 1) return DEFAULT_LIMIT;
    return Math.min(parsed, MAX_LIMIT);
  }

  private buildFilters(query: ActivityLogQuery) {
    const from = this.parseDate(query.from, 'from');
    const to = this.parseDate(query.to, 'to');

    if (from && to && from > to) {
      throw new BadRequestException('`from` date must be before or equal to `to` date');
    }

    return {
      eventType: query.eventType?.trim() || undefined,
      actorType: query.actorType,
      actorId: query.actorId?.trim() || undefined,
      resourceType: query.resourceType?.trim() || undefined,
      resourceId: query.resourceId?.trim() || undefined,
      from,
      to,
      search: query.search?.trim() || undefined,
    };
  }

  private parseDate(value: string | undefined, field: string): Date | undefined {
    if (!value) return undefined;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException(`Invalid \`${field}\` date`);
    }
    return date;
  }

  private toCsv(items: Array<Record<string, unknown>>): string {
    if (!items.length) return '';

    const columns = Array.from(
      items.reduce((set, item) => {
        Object.keys(item).forEach((key) => set.add(key));
        return set;
      }, new Set<string>()),
    );

    const escape = (value: unknown): string => {
      if (value === null || value === undefined) return '';
      const str = value instanceof Date ? value.toISOString() : String(value);
      return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
    };

    const header = columns.map(escape).join(',');
    const rows = items.map((item) => columns.map((col) => escape(item[col])).join(','));
    return [header, ...rows].join('\n');
  }
}
