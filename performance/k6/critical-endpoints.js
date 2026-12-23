import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Rate } from 'k6/metrics';

const BASE_URL = (__ENV.TARGET_API_URL || 'http://localhost:8000').replace(/\/$/, '');

const errorRate = new Rate('errors');

// Critical API endpoints to load test (Issue #1564).
const ENDPOINTS = [
  { method: 'POST', path: '/auth/login', body: JSON.stringify({ email: 'loadtest@example.test', password: 'LoadTest!1234' }) },
  { method: 'GET', path: '/pets' },
  { method: 'GET', path: '/appointments' },
  { method: 'GET', path: '/medical-records' },
  { method: 'GET', path: '/search' },
];

const headers = { 'Content-Type': 'application/json' };

export const options = {
  scenarios: {
    critical_api: {
      exec: 'criticalApi',
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { target: 100, duration: '2m' },   // ramp-up to 100 concurrent users over 2 minutes
        { target: 100, duration: '5m' },   // sustain for 5 minutes
        { target: 0, duration: '30s' },    // ramp down
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: {
    'errors': ['rate<0.01'],                       // error rate < 1%
    'http_req_duration': ['p(95)<500'],            // p95 latency < 500ms
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
  summaryExport: 'k6-summary.json',                // results output as summary JSON
};

export function criticalApi() {
  const endpoint = ENDPOINTS[__VU % ENDPOINTS.length];

  group(`critical api ${endpoint.method} ${endpoint.path}`, () => {
    const res = http.request(
      endpoint.method,
      `${BASE_URL}${endpoint.path}`,
      endpoint.body,
      { headers },
    );

    const ok = check(res, {
      'status is 2xx': (r) => r.status >= 200 && r.status < 300,
    });

    errorRate.add(!ok);
  });

  sleep(1);
}
