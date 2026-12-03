import {
  ActivityCancellationType,
  ApplicationFailure,
  CancellationScope,
  isCancellation,
  proxyActivities,
  sleep,
} from '@temporalio/workflow';
import type { FetchSupplierInput, SupplierActivities } from './activities';
import { selectBestHotelRate, SupplierFetchOutcome } from './comparison';
import type {
  SearchHotelsRequest,
  SupplierHotel,
  SupplierName,
  WorkflowHotelSearchResult,
} from '../types';

export const DEFAULT_SUPPLIER_TIMEOUT_MS = 5000;

export interface HotelSearchWorkflowInput extends SearchHotelsRequest {
  supplierBaseUrl?: string;
  supplierTimeoutMs?: number;
}

const { fetchSupplierAHotels, fetchSupplierBHotels } = proxyActivities<SupplierActivities>({
  startToCloseTimeout: '10 seconds',
  cancellationType: ActivityCancellationType.TRY_CANCEL,
  retry: {
    maximumAttempts: 3,
    initialInterval: '100ms',
    backoffCoefficient: 2,
    maximumInterval: '1s',
  },
});

async function fetchSupplierWithTimeout(
  supplier: SupplierName,
  activityCall: () => Promise<SupplierHotel[]>,
  timeoutMs: number
): Promise<SupplierFetchOutcome> {
  const activityScope = new CancellationScope();
  const timerScope = new CancellationScope();
  let timedOut = false;

  const activityPromise = activityScope.run(activityCall);
  const timeoutPromise = timerScope
    .run(() => sleep(timeoutMs))
    .then(() => {
      timedOut = true;
      activityScope.cancel();
    })
    .catch((err) => {
      if (!isCancellation(err)) {
        throw err;
      }
    });

  try {
    const hotels = await activityPromise;
    timerScope.cancel();
    return {
      supplier,
      status: 'ok',
      hotels,
    };
  } catch (err) {
    timerScope.cancel();
    if (isCancellation(err)) {
      if (CancellationScope.current().consideredCancelled) {
        throw err;
      }
      return {
        supplier,
        status: 'timeout',
        hotels: [],
        error: timedOut
          ? `${supplier} timed out after ${timeoutMs}ms`
          : `${supplier} activity was cancelled`,
      };
    }

    return {
      supplier,
      status: 'error',
      hotels: [],
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    await timeoutPromise.catch(() => undefined);
  }
}

export async function hotelRateComparatorWorkflow(
  input: HotelSearchWorkflowInput
): Promise<WorkflowHotelSearchResult> {
  const timeoutMs = input.supplierTimeoutMs ?? DEFAULT_SUPPLIER_TIMEOUT_MS;

  const activityInput: FetchSupplierInput = {
    city: input.city,
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    scenario: input.scenario,
    requestId: input.requestId,
    supplierBaseUrl: input.supplierBaseUrl,
  };

  // Call Supplier A and Supplier B in parallel
  const [outcomeA, outcomeB] = await Promise.all([
    fetchSupplierWithTimeout(
      'Supplier A',
      () => fetchSupplierAHotels(activityInput),
      timeoutMs
    ),
    fetchSupplierWithTimeout(
      'Supplier B',
      () => fetchSupplierBHotels(activityInput),
      timeoutMs
    ),
  ]);

  try {
    return selectBestHotelRate({
      city: input.city,
      checkIn: input.checkIn,
      checkOut: input.checkOut,
      outcomeA,
      outcomeB,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Both suppliers failed';
    throw ApplicationFailure.nonRetryable(message, 'ALL_SUPPLIERS_FAILED');
  }
}
