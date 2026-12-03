import { describe, expect, it } from 'vitest';
import { selectBestHotelRate } from '../src/temporal/comparison';
import { getDummyHotelsForCity } from '../src/data/dummyHotels';

describe('Comparison logic unit tests (Basic Scenarios)', () => {
  const baseParams = {
    city: 'New York',
    checkIn: '2026-12-10',
    checkOut: '2026-12-11',
  };

  it('1. Supplier A cheaper -> returns Supplier A result', () => {
    const result = selectBestHotelRate({
      ...baseParams,
      outcomeA: {
        supplier: 'Supplier A',
        status: 'ok',
        hotels: [
          { hotelId: 'a1', name: 'Alpha Grand', price: 110 },
          { hotelId: 'a2', name: 'Alpha Inn', price: 140 },
        ],
      },
      outcomeB: {
        supplier: 'Supplier B',
        status: 'ok',
        hotels: [{ hotelId: 'b1', name: 'Beta Plaza', price: 165 }],
      },
    });

    expect(result.status).toBe('found');
    if (result.status === 'found') {
      expect(result.supplier).toBe('Supplier A');
      expect(result.hotelName).toBe('Alpha Grand');
      expect(result.price).toBe(110);
    }
  });

  it('2. Supplier B cheaper -> returns Supplier B result', () => {
    const result = selectBestHotelRate({
      ...baseParams,
      outcomeA: {
        supplier: 'Supplier A',
        status: 'ok',
        hotels: [{ hotelId: 'a1', name: 'Alpha Plaza', price: 185 }],
      },
      outcomeB: {
        supplier: 'Supplier B',
        status: 'ok',
        hotels: [
          { hotelId: 'b1', name: 'Beta Comfort', price: 125 },
          { hotelId: 'b2', name: 'Beta Luxury', price: 240 },
        ],
      },
    });

    expect(result.status).toBe('found');
    if (result.status === 'found') {
      expect(result.supplier).toBe('Supplier B');
      expect(result.hotelName).toBe('Beta Comfort');
      expect(result.price).toBe(125);
    }
  });

  it('3. Both return same rate -> picks deterministically (Supplier A)', () => {
    const result = selectBestHotelRate({
      ...baseParams,
      outcomeA: {
        supplier: 'Supplier A',
        status: 'ok',
        hotels: [{ hotelId: 'a-tie', name: 'Meridian Hotel', price: 150 }],
      },
      outcomeB: {
        supplier: 'Supplier B',
        status: 'ok',
        hotels: [{ hotelId: 'b-tie', name: 'Meridian Hotel', price: 150 }],
      },
    });

    expect(result.status).toBe('found');
    if (result.status === 'found') {
      expect(result.supplier).toBe('Supplier A');
      expect(result.bestRate.hotelId).toBe('a-tie');
      expect(result.price).toBe(150);
    }
  });

  it('4. Supplier A fails, B succeeds -> returns B result', () => {
    const result = selectBestHotelRate({
      ...baseParams,
      outcomeA: {
        supplier: 'Supplier A',
        status: 'error',
        hotels: [],
        error: 'HTTP 503',
      },
      outcomeB: {
        supplier: 'Supplier B',
        status: 'ok',
        hotels: [{ hotelId: 'b1', name: 'Beta Fallback', price: 160 }],
      },
    });

    expect(result.status).toBe('found');
    if (result.status === 'found') {
      expect(result.supplier).toBe('Supplier B');
      expect(result.hotelName).toBe('Beta Fallback');
      expect(result.price).toBe(160);
    }
  });

  it('5. Both fail -> throws error', () => {
    expect(() =>
      selectBestHotelRate({
        ...baseParams,
        outcomeA: {
          supplier: 'Supplier A',
          status: 'error',
          hotels: [],
          error: 'Supplier A 500',
        },
        outcomeB: {
          supplier: 'Supplier B',
          status: 'error',
          hotels: [],
          error: 'Supplier B 502',
        },
      })
    ).toThrow(/Both suppliers failed/);
  });

  it('6. One returns empty -> uses available result', () => {
    const result = selectBestHotelRate({
      ...baseParams,
      outcomeA: {
        supplier: 'Supplier A',
        status: 'ok',
        hotels: [],
      },
      outcomeB: {
        supplier: 'Supplier B',
        status: 'ok',
        hotels: [{ hotelId: 'b1', name: 'Beta Only', price: 145 }],
      },
    });

    expect(result.status).toBe('found');
    if (result.status === 'found') {
      expect(result.supplier).toBe('Supplier B');
      expect(result.hotelName).toBe('Beta Only');
      expect(result.price).toBe(145);
    }
  });

  it('7. Both return empty -> returns "No hotels found"', () => {
    const result = selectBestHotelRate({
      ...baseParams,
      outcomeA: {
        supplier: 'Supplier A',
        status: 'ok',
        hotels: [],
      },
      outcomeB: {
        supplier: 'Supplier B',
        status: 'ok',
        hotels: [],
      },
    });

    expect(result.status).toBe('not_found');
    if (result.status === 'not_found') {
      expect(result.message).toBe('No hotels found');
    }
  });

  it('Dummy data returns city inventory scaled by nights', () => {
    const oneNight = getDummyHotelsForCity('New York', 'A', '2026-12-10', '2026-12-11');
    const twoNights = getDummyHotelsForCity('New York', 'A', '2026-12-10', '2026-12-12');
    expect(oneNight.length).toBeGreaterThan(0);
    expect(twoNights[0].price).toBe(oneNight[0].price * 2);
  });
});
