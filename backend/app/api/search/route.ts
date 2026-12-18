import esClient from 'lib/elasticsearch';
import { NextResponse } from 'next/server';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const SEARCHABLE_INDICES = ['pets', 'vets', 'medical_records', 'clinics'] as const;
type SearchableType = (typeof SEARCHABLE_INDICES)[number] | 'all';

const INDEX_FIELDS: Record<string, string[]> = {
  pets: ['name^3', 'breed^2', 'breedDescription^2', 'description', 'species', 'color', 'medicalConditions'],
  vets: ['vetName^3', 'clinicName^2', 'specializations', 'city', 'state'],
  medical_records: ['diagnosis^2', 'treatment^2', 'notes', 'recordType', 'conditions'],
  clinics: ['clinicName^3', 'description^2', 'address', 'city', 'state', 'services'],
};

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
type DayKey = (typeof DAY_KEYS)[number];

interface DayHours {
  open?: string;
  close?: string;
  closed?: boolean;
}

interface OperatingHours {
  [day: string]: DayHours | undefined;
}

interface HolidayClosure {
  date: string;
  reason?: string;
}

function sanitize(input: string): string {
  return input.replace(/[<>"'`;\\]/g, '').trim().slice(0, 500);
}

function parseSort(sort: string | null): Record<string, any>[] {
  if (sort === 'recent') return [{ createdAt: { order: 'desc' } }];
  return [{ _score: { order: 'desc' } }];
}

function toMinutes(time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return null;
  const hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function isHoliday(date: Date, holidays?: HolidayClosure[]): boolean {
  if (!holidays || holidays.length === 0) return false;
  const iso = date.toISOString().slice(0, 10);
  return holidays.some((h) => h.date === iso);
}

function getClinicStatus(
  operatingHours?: OperatingHours,
  holidays?: HolidayClosure[],
  now: Date = new Date(),
): { isOpen: boolean; nextOpen?: string } {
  if (!operatingHours) return { isOpen: false };

  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  for (let offset = 0; offset < 7; offset++) {
    const candidate = new Date(now);
    candidate.setDate(now.getDate() + offset);
    const dayKey = DAY_KEYS[candidate.getDay()] as DayKey;
    const day = operatingHours[dayKey];

    if (!day || day.closed || !day.open || !day.close) continue;
    if (isHoliday(candidate, holidays)) continue;

    const openMinutes = toMinutes(day.open);
    const closeMinutes = toMinutes(day.close);
    if (openMinutes === null || closeMinutes === null) continue;

    if (offset === 0) {
      if (nowMinutes >= openMinutes && nowMinutes < closeMinutes) {
        return { isOpen: true };
      }
      if (nowMinutes < openMinutes) {
        return { isOpen: false, nextOpen: `${dayKey} ${day.open}` };
      }
      continue;
    }

    return { isOpen: false, nextOpen: `${dayKey} ${day.open}` };
  }

  return { isOpen: false };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  const rawQuery = searchParams.get('q') ?? '';
  const type = (searchParams.get('type') ?? 'all') as SearchableType;
  const limit = Math.min(
    parseInt(searchParams.get('limit') ?? String(DEFAULT_LIMIT), 10) || DEFAULT_LIMIT,
    MAX_LIMIT,
  );
  const offset = Math.max(parseInt(searchParams.get('offset') ?? '0', 10) || 0, 0);
  const sort = searchParams.get('sort');

  if (!rawQuery) {
    return NextResponse.json({ error: 'Query parameter "q" is required' }, { status: 400 });
  }

  const query = sanitize(rawQuery);
  if (!query) {
    return NextResponse.json({ error: 'Invalid query' }, { status: 400 });
  }

  const indices =
    type === 'all'
      ? SEARCHABLE_INDICES
      : SEARCHABLE_INDICES.filter((i) => i === type || i === `${type}s`);

  if (indices.length === 0) {
    return NextResponse.json(
      { error: `Invalid type. Must be one of: pet, vet, record, clinic, or omit for all` },
      { status: 400 },
    );
  }

  try {
    const searches = indices.flatMap((index) => [
      { index },
      {
        from: offset,
        size: limit,
        query: {
          bool: {
            must: [
              {
                multi_match: {
                  query,
                  fields: INDEX_FIELDS[index],
                  fuzziness: 'AUTO',
                  type: 'best_fields',
                },
              },
            ],
          },
        },
        sort: parseSort(sort),
        highlight: {
          pre_tags: ['<mark>'],
          post_tags: ['</mark>'],
          fields: Object.fromEntries(
            INDEX_FIELDS[index].map((f) => [f.replace(/\^\d+$/, ''), { fragment_size: 150, number_of_fragments: 3 }]),
          ),
        },
      },
    ]);

    const msearchResponse = await esClient.msearch({ searches });

    const results: Record<string, any> = {};
    let totalHits = 0;

    msearchResponse.responses.forEach((res: any, i: number) => {
      const index = indices[i];
      if ('error' in res) {
        results[index] = { hits: [], total: 0, error: res.error.reason };
        return;
      }
      const hits = res.hits?.hits ?? [];
      const total = typeof res.hits?.total === 'object' ? res.hits.total.value : (res.hits?.total ?? 0);
      totalHits += total;
      results[index] = {
        hits: hits.map((h: any) => {
          const source = h._source ?? {};
          const mapped: Record<string, any> = {
            id: h._id,
            score: h._score,
            ...source,
            highlights: h.highlight ?? {},
          };
          if (index === 'vets') {
            const status = getClinicStatus(source.operatingHours, source.holidays);
            mapped.isOpen = status.isOpen;
            mapped.nextOpen = status.nextOpen;
          }
          return mapped;
        }),
        total,
      };
    });

    return NextResponse.json({
      query,
      type,
      limit,
      offset,
      totalHits,
      hasMore: offset + limit < totalHits,
      results,
    });
  } catch (err: any) {
    console.error('[search/route] error:', err);
    return NextResponse.json({ error: 'Search service unavailable' }, { status: 503 });
  }
}
