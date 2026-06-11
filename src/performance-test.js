import http from 'k6/http';
import { check, sleep } from 'k6';
import { SharedArray } from 'k6/data';
import { Trend, Rate, Counter } from 'k6/metrics';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.1.0/index.js';

const productIds = new SharedArray('productIds', function () {
  return JSON.parse(open('../data/products.json')).productIds;
});

const BASE_URL = __ENV.BASE_URL || 'https://fakestoreapi.com';

const productDuration = new Trend('product_req_duration', true);
const successRate = new Rate('success_rate');
const errorCounter = new Counter('errors_total');

const profiles = {
  full: [
    { duration: '100s', target: 100 },
    { duration: '25m', target: 100 },
    { duration: '100s', target: 0 },
  ],
  quick: [
    { duration: '30s', target: 100 },
    { duration: '60s', target: 100 },
    { duration: '30s', target: 0 },
  ],
  smoke: [
    { duration: '10s', target: 5 },
    { duration: '30s', target: 5 },
    { duration: '10s', target: 0 },
  ],
};

export const options = {
  scenarios: {
    fakestore_load: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: profiles[__ENV.PROFILE] || profiles.full,
      gracefulRampDown: '10s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<2000'],
    checks: ['rate>0.99'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
};

export default function () {
  sleep(4 + Math.random() * 4);

  const productId = productIds[Math.floor(Math.random() * productIds.length)];

  const res = http.get(`${BASE_URL}/products/${productId}`, {
    tags: { name: 'GET /products/{id}' },
  });

  productDuration.add(res.timings.duration);

  const ok = check(res, {
    'status es 200': (r) => r.status === 200,
    'respuesta es JSON valido': (r) => {
      try {
        JSON.parse(r.body);
        return true;
      } catch (e) {
        return false;
      }
    },
    'el ID del producto coincide': (r) => {
      try {
        return JSON.parse(r.body).id === productId;
      } catch (e) {
        return false;
      }
    },
    'el producto tiene titulo y precio': (r) => {
      try {
        const body = JSON.parse(r.body);
        return typeof body.title === 'string' && typeof body.price === 'number';
      } catch (e) {
        return false;
      }
    },
  });

  successRate.add(ok);
  if (!ok) {
    errorCounter.add(1);
    console.error(`Fallo en producto ${productId}: HTTP ${res.status}`);
  }
}

export function handleSummary(data) {
  return {
    stdout: textSummary(data, { indent: ' ', enableColors: true }),
    'results/summary.json': JSON.stringify(data, null, 2),
    'results/summary.txt': textSummary(data, { indent: ' ', enableColors: false }),
  };
}
