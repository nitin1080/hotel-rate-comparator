import { CancelledFailure, Context } from '@temporalio/activity';
import { ScenarioMode, SupplierHotel } from '../types';

export interface FetchSupplierInput {
  city: string;
  checkIn: string;
  checkOut: string;
  scenario?: ScenarioMode;
  requestId?: string;
  supplierBaseUrl?: string;
}

export interface SupplierActivities {
  fetchSupplierAHotels(input: FetchSupplierInput): Promise<SupplierHotel[]>;
  fetchSupplierBHotels(input: FetchSupplierInput): Promise<SupplierHotel[]>;
}

async function fetchFromSupplierEndpoint(
  endpointPath: '/supplierA/hotels' | '/supplierB/hotels',
  supplierLabel: string,
  input: FetchSupplierInput
): Promise<SupplierHotel[]> {
  const ctx = Context.current();
  const baseUrl =
    input.supplierBaseUrl ?? process.env.SUPPLIER_BASE_URL ?? 'http://127.0.0.1:4000';

  const url = new URL(endpointPath, baseUrl);
  url.searchParams.set('city', input.city);
  url.searchParams.set('checkIn', input.checkIn);
  url.searchParams.set('checkOut', input.checkOut);
  if (input.scenario) {
    url.searchParams.set('scenario', input.scenario);
  }
  if (input.requestId) {
    url.searchParams.set('requestId', input.requestId);
  }

  // Heartbeat periodically so Temporal delivers cancellation signals promptly
  // while waiting on slow or stalled supplier HTTP calls.
  const heartbeatInterval = setInterval(() => {
    try {
      ctx.heartbeat();
    } catch {
      // Ignore heartbeat errors if context already finalized
    }
  }, 200);

  try {
    ctx.heartbeat();

    const response = await fetch(url.toString(), {
      method: 'GET',
      signal: ctx.cancellationSignal,
      headers: {
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      let message = `${supplierLabel} returned HTTP ${response.status}`;
      try {
        const body = (await response.json()) as { error?: string };
        if (body?.error) {
          message = body.error;
        }
      } catch {
        // Ignore JSON parse error on error response
      }
      throw new Error(message);
    }

    const data = (await response.json()) as SupplierHotel[];
    return Array.isArray(data) ? data : [];
  } catch (err) {
    if (ctx.cancellationSignal.aborted) {
      throw new CancelledFailure(`${supplierLabel} activity cancelled`);
    }
    throw err;
  } finally {
    clearInterval(heartbeatInterval);
  }
}

export function createActivities(defaultBaseUrl?: string): SupplierActivities {
  return {
    async fetchSupplierAHotels(input: FetchSupplierInput): Promise<SupplierHotel[]> {
      return fetchFromSupplierEndpoint('/supplierA/hotels', 'Supplier A', {
        ...input,
        supplierBaseUrl: input.supplierBaseUrl ?? defaultBaseUrl,
      });
    },
    async fetchSupplierBHotels(input: FetchSupplierInput): Promise<SupplierHotel[]> {
      return fetchFromSupplierEndpoint('/supplierB/hotels', 'Supplier B', {
        ...input,
        supplierBaseUrl: input.supplierBaseUrl ?? defaultBaseUrl,
      });
    },
  };
}

export const { fetchSupplierAHotels, fetchSupplierBHotels } = createActivities();
