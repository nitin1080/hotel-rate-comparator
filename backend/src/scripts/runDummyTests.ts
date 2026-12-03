import assert from 'assert';
import { bootstrap } from '../index';
import { getAvailableCities } from '../data/dummyHotels';
import { WorkflowHotelSearchResult } from '../types';

/**
 * Node.js end-to-end test script that boots the Express server + Temporal runtime
 * and tests all Basic & Advanced scenarios using the Node.js dummy dataset.
 */
async function run(): Promise<void> {
  process.env.PORT = '0';
  const { port, shutdown } = await bootstrap();
  const baseUrl = `http://127.0.0.1:${port}`;

  console.log(`\n=== Running Node.js Dummy Data E2E Tests against ${baseUrl} ===\n`);

  try {
    // 1. Verify dummy cities endpoint
    const citiesRes = await fetch(`${baseUrl}/api/cities`);
    assert.strictEqual(citiesRes.status, 200);
    const { cities } = (await citiesRes.json()) as {
      cities: Array<{ city: string; country: string }>;
    };
    assert.strictEqual(cities.length, getAvailableCities().length);
    console.log(`[PASS] Loaded ${cities.length} Node.js dummy cities`);

    // 2. Test default dummy data search across real dummy cities
    for (const { city } of cities) {
      const res = await fetch(`${baseUrl}/api/search-hotels`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          city,
          checkIn: '2026-12-15',
          checkOut: '2026-12-17',
        }),
      });
      assert.strictEqual(res.status, 200);
      const data = (await res.json()) as WorkflowHotelSearchResult;
      assert.strictEqual(data.status, 'found');
      if (data.status === 'found') {
        console.log(
          `[PASS] ${city}: Best rate = ${data.hotelName} ($${data.price}) via ${data.supplier}`
        );
      }
    }

    // 3. Test scenario matrix via Node.js dummy data behaviors
    const scenarios: Array<{
      name: string;
      payload: Record<string, unknown>;
      verify: (status: number, body: Record<string, unknown>) => void;
    }> = [
      {
        name: 'Supplier A cheaper',
        payload: { city: 'London', checkIn: '2026-12-15', checkOut: '2026-12-16', scenario: 'supplierA_cheaper' },
        verify: (status, body) => {
          assert.strictEqual(status, 200);
          assert.strictEqual(body.supplier, 'Supplier A');
        },
      },
      {
        name: 'Supplier B cheaper',
        payload: { city: 'New York', checkIn: '2026-12-15', checkOut: '2026-12-16', scenario: 'supplierB_cheaper' },
        verify: (status, body) => {
          assert.strictEqual(status, 200);
          assert.strictEqual(body.supplier, 'Supplier B');
        },
      },
      {
        name: 'Same rate deterministic tie -> Supplier A',
        payload: { city: 'Paris', checkIn: '2026-12-15', checkOut: '2026-12-16', scenario: 'same_rate' },
        verify: (status, body) => {
          assert.strictEqual(status, 200);
          assert.strictEqual(body.supplier, 'Supplier A');
        },
      },
      {
        name: 'Supplier A fails, B succeeds',
        payload: { city: 'Tokyo', checkIn: '2026-12-15', checkOut: '2026-12-16', scenario: 'supplierA_fails' },
        verify: (status, body) => {
          assert.strictEqual(status, 200);
          assert.strictEqual(body.supplier, 'Supplier B');
        },
      },
      {
        name: 'Both fail -> HTTP 502 error',
        payload: { city: 'Mumbai', checkIn: '2026-12-15', checkOut: '2026-12-16', scenario: 'both_fail' },
        verify: (status, body) => {
          assert.strictEqual(status, 502);
          assert.ok(typeof body.error === 'string' && body.error.length > 0);
        },
      },
      {
        name: 'One returns empty -> uses available result',
        payload: { city: 'San Francisco', checkIn: '2026-12-15', checkOut: '2026-12-16', scenario: 'supplierA_empty' },
        verify: (status, body) => {
          assert.strictEqual(status, 200);
          assert.strictEqual(body.supplier, 'Supplier B');
        },
      },
      {
        name: 'Both return empty -> "No hotels found"',
        payload: { city: 'NowhereVille', checkIn: '2026-12-15', checkOut: '2026-12-16' },
        verify: (status, body) => {
          assert.strictEqual(status, 200);
          assert.strictEqual(body.status, 'not_found');
          assert.strictEqual(body.message, 'No hotels found');
        },
      },
      {
        name: 'Supplier A fails 2x before success -> retry policy recovers',
        payload: { city: 'London', checkIn: '2026-12-15', checkOut: '2026-12-16', scenario: 'supplierA_fails_twice' },
        verify: (status, body) => {
          assert.strictEqual(status, 200);
          assert.strictEqual(body.supplier, 'Supplier A');
        },
      },
      {
        name: 'Supplier A >5s slow -> cancels slow activity, proceeds with Supplier B',
        payload: { city: 'New York', checkIn: '2026-12-15', checkOut: '2026-12-16', scenario: 'supplierA_slow' },
        verify: (status, body) => {
          assert.strictEqual(status, 200);
          assert.strictEqual(body.supplier, 'Supplier B');
        },
      },
    ];

    for (const s of scenarios) {
      const res = await fetch(`${baseUrl}/api/search-hotels`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(s.payload),
      });
      const body = (await res.json()) as Record<string, unknown>;
      s.verify(res.status, body);
      console.log(`[PASS] Scenario: ${s.name}`);
    }

    console.log('\nAll Node.js dummy data tests passed!\n');
  } finally {
    await shutdown();
  }
}

run().catch((err) => {
  console.error('[FAIL] Dummy data tests failed:', err);
  process.exit(1);
});
