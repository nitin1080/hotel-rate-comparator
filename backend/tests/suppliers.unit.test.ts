import express from 'express';
import http from 'http';
import { AddressInfo } from 'net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createMockSuppliersRouter,
  resetMockSupplierBehaviors,
  setMockSupplierBehavior,
} from '../src/suppliers/mockSuppliers';
import { SupplierHotel } from '../src/types';

describe('Mock Supplier APIs (/supplierA/hotels & /supplierB/hotels)', () => {
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use('/', createMockSuppliersRouter());
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  beforeEach(() => {
    resetMockSupplierBehaviors();
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('returns Node.js dummy hotel list with hotelId, name, price', async () => {
    const resA = await fetch(`${baseUrl}/supplierA/hotels?city=London&checkIn=2026-12-10&checkOut=2026-12-11`);
    expect(resA.status).toBe(200);
    const hotelsA = (await resA.json()) as SupplierHotel[];
    expect(hotelsA.length).toBeGreaterThan(0);
    expect(hotelsA[0]).toHaveProperty('hotelId');
    expect(hotelsA[0]).toHaveProperty('name');
    expect(typeof hotelsA[0].price).toBe('number');

    const resB = await fetch(`${baseUrl}/supplierB/hotels?city=London&checkIn=2026-12-10&checkOut=2026-12-11`);
    expect(resB.status).toBe(200);
    const hotelsB = (await resB.json()) as SupplierHotel[];
    expect(hotelsB.length).toBeGreaterThan(0);
  });

  it('simulates artificial delays', async () => {
    setMockSupplierBehavior('A', { delayMs: 250 });
    const start = Date.now();
    const res = await fetch(`${baseUrl}/supplierA/hotels?city=Paris`);
    const elapsed = Date.now() - start;
    expect(res.status).toBe(200);
    expect(elapsed).toBeGreaterThanOrEqual(200);
  });

  it('simulates empty responses', async () => {
    setMockSupplierBehavior('B', { empty: true });
    const res = await fetch(`${baseUrl}/supplierB/hotels?city=New York`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual([]);
  });

  it('simulates server errors and fail-N-times before success', async () => {
    setMockSupplierBehavior('A', {
      failTimes: 2,
      statusCode: 500,
      errorMessage: 'Transient 500',
    });

    const r1 = await fetch(`${baseUrl}/supplierA/hotels?city=Tokyo&requestId=retry-1`);
    const r2 = await fetch(`${baseUrl}/supplierA/hotels?city=Tokyo&requestId=retry-1`);
    const r3 = await fetch(`${baseUrl}/supplierA/hotels?city=Tokyo&requestId=retry-1`);

    expect(r1.status).toBe(500);
    expect(r2.status).toBe(500);
    expect(r3.status).toBe(200);
    const hotels = (await r3.json()) as SupplierHotel[];
    expect(hotels.length).toBeGreaterThan(0);
  });
});
