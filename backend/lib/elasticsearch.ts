import { Client, errors } from '@elastic/elasticsearch';
import { Logger } from '@nestjs/common';

const logger = new Logger('Elasticsearch');

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

const esClient = new Client({
  node: process.env.ELASTICSEARCH_URL ?? 'http://localhost:9200',
  ...(process.env.ELASTICSEARCH_API_KEY
    ? { auth: { apiKey: process.env.ELASTICSEARCH_API_KEY } }
    : {}),
  requestTimeout: parseInt(process.env.ELASTICSEARCH_TIMEOUT ?? '10000', 10),
  maxRetries: 3,
});

export default esClient;

// ---------------------------------------------------------------------------
// Index definitions
// ---------------------------------------------------------------------------

export const INDEX_PETS = 'pets';
export const INDEX_VETS = 'vets';
export const INDEX_MEDICAL_RECORDS = 'medical_records';
export const INDEX_CLINICS = 'clinics';

const INDEX_MAPPINGS: Record<string, object> = {
  [INDEX_PETS]: {
    mappings: {
      properties: {
        name: { type: 'text', fields: { keyword: { type: 'keyword' } } },
        species: { type: 'keyword' },
        breed: { type: 'text', fields: { keyword: { type: 'keyword' } } },
        breedDescription: { type: 'text' },
        color: { type: 'keyword' },
        gender: { type: 'keyword' },
        dateOfBirth: { type: 'date' },
        microchipNumber: { type: 'keyword' },
        isActive: { type: 'boolean' },
        ownerId: { type: 'keyword' },
      },
    },
  },
  [INDEX_VETS]: {
    mappings: {
      properties: {
        vetName: { type: 'text', fields: { keyword: { type: 'keyword' } } },
        clinicName: { type: 'text', fields: { keyword: { type: 'keyword' } } },
        specializations: { type: 'text', fields: { keyword: { type: 'keyword' } } },
        city: { type: 'keyword' },
        state: { type: 'keyword' },
        address: { type: 'text' },
        location: { type: 'geo_point' },
      },
    },
  },
  [INDEX_MEDICAL_RECORDS]: {
    mappings: {
      properties: {
        diagnosis: { type: 'text', fields: { keyword: { type: 'keyword' } } },
        treatment: { type: 'text', fields: { keyword: { type: 'keyword' } } },
        notes: { type: 'text' },
        recordType: { type: 'keyword' },
        visitDate: { type: 'date' },
        petId: { type: 'keyword' },
        vetId: { type: 'keyword' },
      },
    },
  },
  [INDEX_CLINICS]: {
    mappings: {
      properties: {
        clinicName: { type: 'text', fields: { keyword: { type: 'keyword' } } },
        description: { type: 'text' },
        address: { type: 'text' },
        city: { type: 'keyword' },
        state: { type: 'keyword' },
        location: { type: 'geo_point' },
      },
    },
  },
};

// ---------------------------------------------------------------------------
// Index management
// ---------------------------------------------------------------------------

/** Create an index with its mapping if it does not already exist. */
export async function ensureIndex(index: string): Promise<void> {
  try {
    const exists = await esClient.indices.exists({ index });
    if (!exists) {
      await esClient.indices.create({
        index,
        body: INDEX_MAPPINGS[index] ?? {},
      });
      logger.log(`Index "${index}" created`);
    }
  } catch (err) {
    logger.error(`Failed to ensure index "${index}"`, err);
    throw err;
  }
}

/** Create all application indices. */
export async function ensureAllIndices(): Promise<void> {
  await Promise.all(
    [INDEX_PETS, INDEX_VETS, INDEX_MEDICAL_RECORDS, INDEX_CLINICS].map(ensureIndex),
  );
}

/** Delete an index (use with caution). */
export async function deleteIndex(index: string): Promise<void> {
  try {
    await esClient.indices.delete({ index });
    logger.log(`Index "${index}" deleted`);
  } catch (err) {
    if (err instanceof errors.ResponseError && err.statusCode === 404) return;
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Document operations
// ---------------------------------------------------------------------------

export interface IndexDocumentOptions {
  index: string;
  id: string;
  document: Record<string, unknown>;
}

/** Index (create or replace) a single document. */
export async function indexDocument(opts: IndexDocumentOptions): Promise<void> {
  try {
    await esClient.index({ index: opts.index, id: opts.id, document: opts.document });
  } catch (err) {
    logger.error(`Failed to index document ${opts.id} in "${opts.index}"`, err);
    throw err;
  }
}

/** Delete a document by id. */
export async function deleteDocument(index: string, id: string): Promise<void> {
  try {
    await esClient.delete({ index, id });
  } catch (err) {
    if (err instanceof errors.ResponseError && err.statusCode === 404) return;
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Search utilities
// ---------------------------------------------------------------------------

export interface SearchOptions {
  index: string;
  query: object;
  from?: number;
  size?: number;
  sort?: object[];
  aggs?: object;
  highlight?: object;
}

export interface SearchResponse<T = Record<string, unknown>> {
  results: T[];
  total: number;
  searchTime: number;
  aggregations?: Record<string, unknown>;
}

/** Execute a search and return typed results. */
export async function search<T = Record<string, unknown>>(
  opts: SearchOptions,
): Promise<SearchResponse<T>> {
  const start = Date.now();
  try {
    const response = await (esClient as any).search({
      index: opts.index,
      from: opts.from ?? 0,
      size: opts.size ?? 10,
      body: {
        query: opts.query,
        ...(opts.sort ? { sort: opts.sort } : {}),
        ...(opts.aggs ? { aggs: opts.aggs } : {}),
        ...(opts.highlight ? { highlight: opts.highlight } : {}),
      },
    });

    const hits = response.hits;
    const total = typeof hits.total === 'object' ? hits.total.value : (hits.total ?? 0);
    const results: T[] = hits.hits.map((h: any) => ({
      ...h._source,
      _id: h._id,
      _score: h._score,
      ...(h.highlight ? { _highlight: h.highlight } : {}),
    }));

    return {
      results,
      total,
      searchTime: Date.now() - start,
      aggregations: response.aggregations,
    };
  } catch (err) {
    logger.error(`Search failed on index "${opts.index}"`, err);
    throw err;
  }
}

/** Build a standard bool query with must + filter clauses. */
export function buildBoolQuery(
  mustClauses: object[],
  filterClauses: object[],
): object {
  return {
    bool: {
      must: mustClauses.length ? mustClauses : [{ match_all: {} }],
      filter: filterClauses,
    },
  };
}

// ---------------------------------------------------------------------------
// Full-text search across pets, medical records, clinics and vets
// ---------------------------------------------------------------------------

export type SearchResultType = 'pet' | 'medical_record' | 'clinic' | 'vet';

export interface FullTextSearchHit {
  type: SearchResultType;
  id: string;
  score: number;
  title: string;
  subtitle?: string;
  highlights: Record<string, string[]>;
  source: Record<string, unknown>;
}

export interface FullTextSearchGroup {
  type: SearchResultType;
  total: number;
  hits: FullTextSearchHit[];
}

export interface FullTextSearchOptions {
  query: string;
  from?: number;
  size?: number;
  types?: SearchResultType[];
}

export interface FullTextSearchResponse {
  query: string;
  total: number;
  searchTime: number;
  groups: FullTextSearchGroup[];
  hits: FullTextSearchHit[];
  hasMore: boolean;
  nextFrom: number;
}

const SEARCH_TYPE_CONFIG: Record<
  SearchResultType,
  { index: string; fields: string[]; titleField: string; subtitleField?: string }
> = {
  pet: {
    index: INDEX_PETS,
    fields: ['name^3', 'breed^2', 'breedDescription', 'species', 'microchipNumber'],
    titleField: 'name',
    subtitleField: 'breed',
  },
  medical_record: {
    index: INDEX_MEDICAL_RECORDS,
    fields: ['diagnosis^3', 'treatment^2', 'notes', 'recordType'],
    titleField: 'diagnosis',
    subtitleField: 'treatment',
  },
  clinic: {
    index: INDEX_CLINICS,
    fields: ['clinicName^3', 'description^2', 'address', 'city', 'state'],
    titleField: 'clinicName',
    subtitleField: 'city',
  },
  vet: {
    index: INDEX_VETS,
    fields: ['vetName^3', 'clinicName^2', 'specializations', 'address', 'city'],
    titleField: 'vetName',
    subtitleField: 'clinicName',
  },
};

const DEFAULT_SEARCH_TYPES: SearchResultType[] = [
  'pet',
  'medical_record',
  'clinic',
  'vet',
];

/**
 * Full-text search across pets, medical records, clinics and vets.
 * Results are grouped by type and include highlighted matched terms.
 * Supports pagination via `from`/`size` for infinite scroll consumers.
 */
export async function fullTextSearch(
  opts: FullTextSearchOptions,
): Promise<FullTextSearchResponse> {
  const start = Date.now();
  const query = (opts.query ?? '').trim();
  const from = Math.max(0, opts.from ?? 0);
  const size = Math.min(Math.max(1, opts.size ?? 10), 100);
  const types = (opts.types && opts.types.length ? opts.types : DEFAULT_SEARCH_TYPES).filter(
    (t): t is SearchResultType => t in SEARCH_TYPE_CONFIG,
  );

  if (!query) {
    return {
      query,
      total: 0,
      searchTime: 0,
      groups: [],
      hits: [],
      hasMore: false,
      nextFrom: from,
    };
  }

  const perTypeSize = Math.max(size, 10);

  const responses = await Promise.all(
    types.map(async (type) => {
      const cfg = SEARCH_TYPE_CONFIG[type];
      try {
        const res = await search<Record<string, unknown>>({
          index: cfg.index,
          from,
          size: perTypeSize,
          query: {
            multi_match: {
              query,
              fields: cfg.fields,
              type: 'best_fields',
              fuzziness: 'AUTO',
            },
          },
          highlight: {
            pre_tags: ['<em>'],
            post_tags: ['</em>'],
            fields: cfg.fields.reduce<Record<string, object>>((acc, f) => {
              const field = f.split('^')[0];
              acc[field] = { fragment_size: 150, number_of_fragments: 3 };
              return acc;
            }, {}),
          },
        });

        const hits: FullTextSearchHit[] = res.results.map((r: any) => ({
          type,
          id: String(r._id ?? ''),
          score: Number(r._score ?? 0),
          title: String(r[cfg.titleField] ?? ''),
          subtitle: cfg.subtitleField ? String(r[cfg.subtitleField] ?? '') : undefined,
          highlights: (r._highlight ?? {}) as Record<string, string[]>,
          source: r,
        }));

        return { type, total: res.total, hits };
      } catch (err) {
        logger.error(`Full-text search failed for type "${type}"`, err);
        return { type, total: 0, hits: [] as FullTextSearchHit[] };
      }
    }),
  );

  const groups: FullTextSearchGroup[] = responses
    .filter((r) => r.hits.length > 0)
    .map((r) => ({ type: r.type, total: r.total, hits: r.hits }));

  const hits = responses
    .flatMap((r) => r.hits)
    .sort((a, b) => b.score - a.score)
    .slice(0, size);

  const total = responses.reduce((sum, r) => sum + r.total, 0);
  const hasMore = responses.some((r) => r.hits.length >= perTypeSize);

  return {
    query,
    total,
    searchTime: Date.now() - start,
    groups,
    hits,
    hasMore,
    nextFrom: from + size,
  };
}

// ---------------------------------------------------------------------------
// Health check
// ---------------------------------------------------------------------------

export interface DependencyHealth {
  status: 'up' | 'down' | 'degraded';
  latency_ms: number;
  last_checked: string;
}

/** Returns true if the Elasticsearch cluster is reachable. */
export async function isHealthy(): Promise<boolean> {
  try {
    await esClient.ping();
    return true;
  } catch {
    return false;
  }
}

/**
 * Detailed Elasticsearch health probe for the /health/detailed endpoint.
 * Bounded by a short timeout so the overall health check stays under 500ms.
 */
export async function checkHealth(timeoutMs = 400): Promise<DependencyHealth> {
  const start = Date.now();
  const lastChecked = new Date().toISOString();
  try {
    const result = await Promise.race([
      esClient.cluster.health(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Elasticsearch health check timed out')), timeoutMs),
      ),
    ]);
    const latency = Date.now() - start;
    const clusterStatus = (result as any)?.status;
    const status: DependencyHealth['status'] =
      clusterStatus === 'red' ? 'down' : clusterStatus === 'yellow' ? 'degraded' : 'up';
    return { status, latency_ms: latency, last_checked: lastChecked };
  } catch {
    return { status: 'down', latency_ms: Date.now() - start, last_checked: lastChecked };
  }
}
