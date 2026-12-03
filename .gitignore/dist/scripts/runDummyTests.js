"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const assert_1 = __importDefault(require("assert"));
const index_1 = require("../index");
const dummyHotels_1 = require("../data/dummyHotels");
/**
 * Node.js end-to-end test script that boots the Express server + Temporal runtime
 * and tests all Basic & Advanced scenarios using the Node.js dummy dataset.
 */
async function run() {
    process.env.PORT = '0';
    const { port, shutdown } = await (0, index_1.bootstrap)();
    const baseUrl = `http://127.0.0.1:${port}`;
    console.log(`\n=== Running Node.js Dummy Data E2E Tests against ${baseUrl} ===\n`);
    try {
        // 1. Verify dummy cities endpoint
        const citiesRes = await fetch(`${baseUrl}/api/cities`);
        assert_1.default.strictEqual(citiesRes.status, 200);
        const { cities } = (await citiesRes.json());
        assert_1.default.strictEqual(cities.length, (0, dummyHotels_1.getAvailableCities)().length);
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
            assert_1.default.strictEqual(res.status, 200);
            const data = (await res.json());
            assert_1.default.strictEqual(data.status, 'found');
            if (data.status === 'found') {
                console.log(`[PASS] ${city}: Best rate = ${data.hotelName} ($${data.price}) via ${data.supplier}`);
            }
        }
        // 3. Test scenario matrix via Node.js dummy data behaviors
        const scenarios = [
            {
                name: 'Supplier A cheaper',
                payload: { city: 'London', checkIn: '2026-12-15', checkOut: '2026-12-16', scenario: 'supplierA_cheaper' },
                verify: (status, body) => {
                    assert_1.default.strictEqual(status, 200);
                    assert_1.default.strictEqual(body.supplier, 'Supplier A');
                },
            },
            {
                name: 'Supplier B cheaper',
                payload: { city: 'New York', checkIn: '2026-12-15', checkOut: '2026-12-16', scenario: 'supplierB_cheaper' },
                verify: (status, body) => {
                    assert_1.default.strictEqual(status, 200);
                    assert_1.default.strictEqual(body.supplier, 'Supplier B');
                },
            },
            {
                name: 'Same rate deterministic tie -> Supplier A',
                payload: { city: 'Paris', checkIn: '2026-12-15', checkOut: '2026-12-16', scenario: 'same_rate' },
                verify: (status, body) => {
                    assert_1.default.strictEqual(status, 200);
                    assert_1.default.strictEqual(body.supplier, 'Supplier A');
                },
            },
            {
                name: 'Supplier A fails, B succeeds',
                payload: { city: 'Tokyo', checkIn: '2026-12-15', checkOut: '2026-12-16', scenario: 'supplierA_fails' },
                verify: (status, body) => {
                    assert_1.default.strictEqual(status, 200);
                    assert_1.default.strictEqual(body.supplier, 'Supplier B');
                },
            },
            {
                name: 'Both fail -> HTTP 502 error',
                payload: { city: 'Mumbai', checkIn: '2026-12-15', checkOut: '2026-12-16', scenario: 'both_fail' },
                verify: (status, body) => {
                    assert_1.default.strictEqual(status, 502);
                    assert_1.default.ok(typeof body.error === 'string' && body.error.length > 0);
                },
            },
            {
                name: 'One returns empty -> uses available result',
                payload: { city: 'San Francisco', checkIn: '2026-12-15', checkOut: '2026-12-16', scenario: 'supplierA_empty' },
                verify: (status, body) => {
                    assert_1.default.strictEqual(status, 200);
                    assert_1.default.strictEqual(body.supplier, 'Supplier B');
                },
            },
            {
                name: 'Both return empty -> "No hotels found"',
                payload: { city: 'NowhereVille', checkIn: '2026-12-15', checkOut: '2026-12-16' },
                verify: (status, body) => {
                    assert_1.default.strictEqual(status, 200);
                    assert_1.default.strictEqual(body.status, 'not_found');
                    assert_1.default.strictEqual(body.message, 'No hotels found');
                },
            },
            {
                name: 'Supplier A fails 2x before success -> retry policy recovers',
                payload: { city: 'London', checkIn: '2026-12-15', checkOut: '2026-12-16', scenario: 'supplierA_fails_twice' },
                verify: (status, body) => {
                    assert_1.default.strictEqual(status, 200);
                    assert_1.default.strictEqual(body.supplier, 'Supplier A');
                },
            },
            {
                name: 'Supplier A >5s slow -> cancels slow activity, proceeds with Supplier B',
                payload: { city: 'New York', checkIn: '2026-12-15', checkOut: '2026-12-16', scenario: 'supplierA_slow' },
                verify: (status, body) => {
                    assert_1.default.strictEqual(status, 200);
                    assert_1.default.strictEqual(body.supplier, 'Supplier B');
                },
            },
        ];
        for (const s of scenarios) {
            const res = await fetch(`${baseUrl}/api/search-hotels`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(s.payload),
            });
            const body = (await res.json());
            s.verify(res.status, body);
            console.log(`[PASS] Scenario: ${s.name}`);
        }
        console.log('\nAll Node.js dummy data tests passed!\n');
    }
    finally {
        await shutdown();
    }
}
run().catch((err) => {
    console.error('[FAIL] Dummy data tests failed:', err);
    process.exit(1);
});
//# sourceMappingURL=runDummyTests.js.map