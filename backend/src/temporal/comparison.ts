import {
  HotelRateResult,
  SupplierHotel,
  SupplierName,
  SupplierOutcomeSummary,
  WorkflowHotelSearchResult,
} from '../types';

export interface SupplierFetchOutcome {
  supplier: SupplierName;
  status: 'ok' | 'error' | 'timeout';
  hotels: SupplierHotel[];
  error?: string;
}

export function pickCheapestFromList(hotels: SupplierHotel[]): SupplierHotel | undefined {
  if (!hotels || hotels.length === 0) {
    return undefined;
  }
  const sorted = [...hotels].sort((a, b) => {
    if (a.price !== b.price) {
      return a.price - b.price;
    }
    return a.hotelId.localeCompare(b.hotelId);
  });
  return sorted[0];
}

function toSummary(outcome: SupplierFetchOutcome): SupplierOutcomeSummary {
  if (outcome.status === 'error' || outcome.status === 'timeout') {
    return {
      supplier: outcome.supplier,
      status: outcome.status,
      hotelCount: 0,
      error: outcome.error,
    };
  }
  const cheapestHotel = pickCheapestFromList(outcome.hotels);
  if (!cheapestHotel) {
    return {
      supplier: outcome.supplier,
      status: 'empty',
      hotelCount: 0,
    };
  }
  return {
    supplier: outcome.supplier,
    status: 'ok',
    hotelCount: outcome.hotels.length,
    cheapestHotel,
  };
}

export function selectBestHotelRate(params: {
  city: string;
  checkIn: string;
  checkOut: string;
  outcomeA: SupplierFetchOutcome;
  outcomeB: SupplierFetchOutcome;
}): WorkflowHotelSearchResult {
  const { city, checkIn, checkOut, outcomeA, outcomeB } = params;

  const summaryA = toSummary(outcomeA);
  const summaryB = toSummary(outcomeB);

  const bothFailed =
    (outcomeA.status === 'error' || outcomeA.status === 'timeout') &&
    (outcomeB.status === 'error' || outcomeB.status === 'timeout');

  if (bothFailed) {
    throw new Error(
      `Both suppliers failed. Supplier A: ${outcomeA.error ?? outcomeA.status}; Supplier B: ${outcomeB.error ?? outcomeB.status}`
    );
  }

  const bestA = outcomeA.status === 'ok' ? pickCheapestFromList(outcomeA.hotels) : undefined;
  const bestB = outcomeB.status === 'ok' ? pickCheapestFromList(outcomeB.hotels) : undefined;

  let winner: HotelRateResult | undefined;

  if (bestA && bestB) {
    // Deterministic tie-breaking: Supplier A wins when rates are equal
    if (bestA.price <= bestB.price) {
      winner = { ...bestA, supplier: 'Supplier A' };
    } else {
      winner = { ...bestB, supplier: 'Supplier B' };
    }
  } else if (bestA) {
    winner = { ...bestA, supplier: 'Supplier A' };
  } else if (bestB) {
    winner = { ...bestB, supplier: 'Supplier B' };
  }

  if (!winner) {
    return {
      status: 'not_found',
      message: 'No hotels found',
      city,
      checkIn,
      checkOut,
      supplierResults: {
        supplierA: summaryA,
        supplierB: summaryB,
      },
    };
  }

  return {
    status: 'found',
    bestRate: winner,
    hotelName: winner.name,
    price: winner.price,
    supplier: winner.supplier,
    city,
    checkIn,
    checkOut,
    supplierResults: {
      supplierA: summaryA,
      supplierB: summaryB,
    },
  };
}
