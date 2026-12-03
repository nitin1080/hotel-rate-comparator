import { TestWorkflowEnvironment } from '@temporalio/testing';
import { Worker } from '@temporalio/worker';
import http from 'http';
import { AddressInfo } from 'net';
import crypto from 'crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/server';
import {
  resetMockSupplierBehaviors,
  setMockSupplierBehavior,
} from '../src/suppliers/mockSuppliers';
import { createActivities } from '../src/temporal/activities';
import { resolveWorkflowsPath, TASK_QUEUE } from '../src/temporal/runtime';
import type { hotelRateComparatorWorkflow } from '../src/temporal/workflows';
import { WorkflowHotelSearchResult } from '../src/types';

describe('Temporal Hotel Rate Comparator Workflow & API Scenario Tests', () => {
  let testEnv: TestWorkflowEnvironment;
  let worker: Worker;
  let workerRunPromise: Promise<void>;
  let httpServer: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    testEnv = await TestWorkflowEnvironment.createLocal();

    const app = createApp({
      getTemporalClient: () => testEnv.client,
      getSupplierBaseUrl: () => baseUrl,
      defaultSupplierTimeoutMs: 5000,
    });

    httpServer = http.createServer(app);
    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        const addr = httpServer.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    worker = await Worker.create({
      connection: testEnv.nativeConnection,
      taskQueue: TASK_QUEUE,
      workflowsPath: resolveWorkflowsPath(),
      activities: createActivities(baseUrl),
    });

    workerRunPromise = worker.run();
  }, 60000);

  beforeEach(() => {
    resetMockSupplierBehaviors();
  });

  afterAll(async () => {
    if (worker) {
      worker.shutdown();
      await workerRunPromise.catch(() => undefined);
    }
    if (httpServer) {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
    if (testEnv) {
      await testEnv.teardown();
    }
  });

  async function postSearch(body: Record<string, unknown>, signal?: AbortSignal) {
    return fetch(`${baseUrl}/api/search-hotels`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  }

  // --- BASIC SCENARIOS ---

  it('Basic 1: Supplier A cheaper -> returns Supplier A result', async () => {
    const res = await postSearch({
      city: 'London',
      checkIn: '2026-12-10',
      checkOut: '2026-12-12',
      scenario: 'supplierA_cheaper',
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as WorkflowHotelSearchResult;
    expect(data.status).toBe('found');
    if (data.status === 'found') {
      expect(data.supplier).toBe('Supplier A');
      expect(data.price).toBe(110);
      expect(data.hotelName).toContain('London');
    }
  });

  it('Basic 2: Supplier B cheaper -> returns Supplier B result', async () => {
    const res = await postSearch({
      city: 'New York',
      checkIn: '2026-12-10',
      checkOut: '2026-12-12',
      scenario: 'supplierB_cheaper',
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as WorkflowHotelSearchResult;
    expect(data.status).toBe('found');
    if (data.status === 'found') {
      expect(data.supplier).toBe('Supplier B');
      expect(data.price).toBe(105);
    }
  });

  it('Basic 3: Both return same rate -> picks deterministically (Supplier A)', async () => {
    const res = await postSearch({
      city: 'Paris',
      checkIn: '2026-12-10',
      checkOut: '2026-12-11',
      scenario: 'same_rate',
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as WorkflowHotelSearchResult;
    expect(data.status).toBe('found');
    if (data.status === 'found') {
      expect(data.supplier).toBe('Supplier A');
      expect(data.price).toBe(150);
    }
  });

  it('Basic 4: Supplier A fails, B succeeds -> returns B result', async () => {
    const res = await postSearch({
      city: 'Tokyo',
      checkIn: '2026-12-10',
      checkOut: '2026-12-11',
      scenario: 'supplierA_fails',
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as WorkflowHotelSearchResult;
    expect(data.status).toBe('found');
    if (data.status === 'found') {
      expect(data.supplier).toBe('Supplier B');
      expect(data.price).toBe(159);
      expect(data.supplierResults.supplierA.status).toBe('error');
    }
  });

  it('Basic 5: Both fail -> returns error', async () => {
    const res = await postSearch({
      city: 'Mumbai',
      checkIn: '2026-12-10',
      checkOut: '2026-12-11',
      scenario: 'both_fail',
    });
    expect(res.status).toBe(502);
    const data = (await res.json()) as { error: string };
    expect(data.error).toMatch(/Both suppliers failed/i);
  });

  it('Basic 6: One returns empty -> uses available result', async () => {
    const res = await postSearch({
      city: 'San Francisco',
      checkIn: '2026-12-10',
      checkOut: '2026-12-11',
      scenario: 'supplierA_empty',
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as WorkflowHotelSearchResult;
    expect(data.status).toBe('found');
    if (data.status === 'found') {
      expect(data.supplier).toBe('Supplier B');
      expect(data.price).toBe(140);
      expect(data.supplierResults.supplierA.status).toBe('empty');
    }
  });

  it('Basic 7: Both return empty -> returns "No hotels found"', async () => {
    const res = await postSearch({
      city: 'Unknown Atlantis',
      checkIn: '2026-12-10',
      checkOut: '2026-12-11',
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as WorkflowHotelSearchResult;
    expect(data.status).toBe('not_found');
    if (data.status === 'not_found') {
      expect(data.message).toBe('No hotels found');
    }
  });

  // --- ADVANCED SCENARIOS ---

  it('Advanced 1: One supplier takes >5s to respond -> cancels slow activity, proceeds with one result', async () => {
    const start = Date.now();
    const res = await postSearch({
      city: 'New York',
      checkIn: '2026-12-10',
      checkOut: '2026-12-11',
      scenario: 'supplierA_slow',
    });
    const elapsed = Date.now() - start;

    expect(res.status).toBe(200);
    const data = (await res.json()) as WorkflowHotelSearchResult;
    expect(data.status).toBe('found');
    if (data.status === 'found') {
      expect(data.supplier).toBe('Supplier B');
      expect(data.price).toBe(142);
      expect(data.supplierResults.supplierA.status).toBe('timeout');
    }
    // Should cancel around 5s rather than waiting full 7s+ or retrying 3x
    expect(elapsed).toBeGreaterThanOrEqual(4800);
    expect(elapsed).toBeLessThan(6800);
  });

  it('Advanced 2: Supplier A fails 2x before success -> succeeds within retry policy', async () => {
    const res = await postSearch({
      city: 'London',
      checkIn: '2026-12-10',
      checkOut: '2026-12-11',
      scenario: 'supplierA_fails_twice',
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as WorkflowHotelSearchResult;
    expect(data.status).toBe('found');
    if (data.status === 'found') {
      expect(data.supplier).toBe('Supplier A');
      expect(data.price).toBe(120);
      expect(data.hotelName).toContain('Resilient Grand');
    }
  });

  it('Advanced 3: User cancels the request mid-way -> workflow stops gracefully', async () => {
    // Make both suppliers take 4s so we can reliably cancel mid-way
    setMockSupplierBehavior('A', {
      delayMs: 4000,
      overrideHotels: [{ hotelId: 'a-slow', name: 'Slow A', price: 100 }],
    });
    setMockSupplierBehavior('B', {
      delayMs: 4000,
      overrideHotels: [{ hotelId: 'b-slow', name: 'Slow B', price: 110 }],
    });

    const requestId = `cancel-test-${crypto.randomUUID()}`;
    const workflowId = `hotel-search-${requestId}`;
    const controller = new AbortController();

    const searchPromise = postSearch(
      {
        city: 'Paris',
        checkIn: '2026-12-10',
        checkOut: '2026-12-11',
        requestId,
      },
      controller.signal
    );

    // Wait briefly so workflow and activities are in-flight, then abort
    await new Promise((r) => setTimeout(r, 400));
    controller.abort();

    await expect(searchPromise).rejects.toThrow();

    // Poll workflow status via Temporal client to confirm graceful cancellation
    const handle = testEnv.client.workflow.getHandle<typeof hotelRateComparatorWorkflow>(
      workflowId
    );

    let statusName = '';
    for (let i = 0; i < 20; i++) {
      const desc = await handle.describe();
      statusName = desc.status.name;
      if (statusName === 'CANCELLED') {
        break;
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    expect(statusName).toBe('CANCELLED');
  });
});
