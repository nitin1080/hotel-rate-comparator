import { Client, WorkflowFailedError } from '@temporalio/client';
import { isCancellation } from '@temporalio/workflow';
import cors from 'cors';
import express, { Express, Request, Response } from 'express';
import crypto from 'crypto';
import { getAvailableCities } from './data/dummyHotels';
import {
  createMockSuppliersRouter,
  resetMockSupplierBehaviors,
  setMockSupplierBehavior,
  SupplierKey,
} from './suppliers/mockSuppliers';
import { TASK_QUEUE } from './temporal/runtime';
import type { hotelRateComparatorWorkflow } from './temporal/workflows';
import { MockSupplierBehavior, ScenarioMode, SearchHotelsRequest } from './types';

export interface AppDependencies {
  getTemporalClient: () => Client | Promise<Client>;
  getSupplierBaseUrl: () => string;
  isReady?: () => boolean;
  defaultSupplierTimeoutMs?: number;
}

function extractErrorMessage(err: unknown): string {
  if (err instanceof WorkflowFailedError) {
    const cause = err.cause as Error | undefined;
    return cause?.message || err.message;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return String(err);
}

function isWorkflowCancelledError(err: unknown): boolean {
  if (err instanceof WorkflowFailedError && err.cause) {
    return isCancellation(err.cause) || err.cause.name === 'CancelledFailure';
  }
  return isCancellation(err);
}

export function createApp(deps: AppDependencies): Express {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    if (deps.isReady && !deps.isReady()) {
      res.status(503).json({ status: 'starting', service: 'hotel-rate-comparator-backend' });
      return;
    }
    res.json({ status: 'ok', service: 'hotel-rate-comparator-backend' });
  });

  app.get('/api/cities', (_req, res) => {
    res.json({ cities: getAvailableCities() });
  });

  // Mock supplier API endpoints: /supplierA/hotels and /supplierB/hotels
  app.use('/', createMockSuppliersRouter());

  // Optional mock-behavior control endpoints for automated tests or manual testing
  app.post('/api/mock-config/:supplier', (req: Request, res: Response) => {
    const supplierParam = String(req.params.supplier ?? '').toUpperCase();
    if (supplierParam !== 'A' && supplierParam !== 'B') {
      res.status(400).json({ error: 'Supplier must be A or B' });
      return;
    }
    setMockSupplierBehavior(supplierParam as SupplierKey, req.body as MockSupplierBehavior);
    res.json({ ok: true, supplier: supplierParam });
  });

  app.post('/api/mock-config/reset', (_req: Request, res: Response) => {
    resetMockSupplierBehaviors();
    res.json({ ok: true });
  });

  const handleSearchHotels = async (req: Request, res: Response): Promise<void> => {
    const source = req.method === 'GET' ? req.query : req.body;
    const city = typeof source?.city === 'string' ? source.city.trim() : '';
    const checkIn = typeof source?.checkIn === 'string' ? source.checkIn.trim() : '';
    const checkOut = typeof source?.checkOut === 'string' ? source.checkOut.trim() : '';
    const scenario =
      typeof source?.scenario === 'string'
        ? (source.scenario as ScenarioMode)
        : undefined;
    const clientRequestId =
      typeof source?.requestId === 'string' && source.requestId.trim()
        ? source.requestId.trim()
        : crypto.randomUUID();

    if (!city) {
      res.status(400).json({ error: 'City is required.' });
      return;
    }
    if (!checkIn || !checkOut) {
      res.status(400).json({ error: 'Check-in and Check-out dates are required.' });
      return;
    }
    const checkInDate = new Date(checkIn);
    const checkOutDate = new Date(checkOut);
    if (Number.isNaN(checkInDate.getTime()) || Number.isNaN(checkOutDate.getTime())) {
      res.status(400).json({ error: 'Invalid check-in or check-out date format.' });
      return;
    }
    if (checkOutDate <= checkInDate) {
      res.status(400).json({ error: 'Check-out date must be after check-in date.' });
      return;
    }

    const workflowId = `hotel-search-${clientRequestId}`;
    const client = await deps.getTemporalClient();
    const payload: SearchHotelsRequest & {
      supplierBaseUrl: string;
      supplierTimeoutMs?: number;
    } = {
      city,
      checkIn,
      checkOut,
      scenario,
      requestId: clientRequestId,
      supplierBaseUrl: deps.getSupplierBaseUrl(),
      supplierTimeoutMs: deps.defaultSupplierTimeoutMs,
    };

    let finished = false;
    const handle = await client.workflow.start<typeof hotelRateComparatorWorkflow>(
      'hotelRateComparatorWorkflow',
      {
        taskQueue: TASK_QUEUE,
        workflowId,
        args: [payload],
      }
    );

    res.setHeader('X-Workflow-Id', workflowId);

    // If the user aborts the HTTP request mid-way, cancel the Temporal workflow gracefully
    const onClientClose = () => {
      if (!finished && !res.writableEnded) {
        void handle.cancel().catch(() => undefined);
      }
    };
    res.on('close', onClientClose);

    try {
      const result = await handle.result();
      finished = true;
      if (!res.writableEnded) {
        res.json({ ...result, workflowId });
      }
    } catch (err) {
      finished = true;
      if (res.writableEnded) {
        return;
      }
      if (isWorkflowCancelledError(err)) {
        res.status(499).json({
          error: 'Search request was cancelled.',
          cancelled: true,
          workflowId,
        });
        return;
      }
      res.status(502).json({
        error: extractErrorMessage(err),
        workflowId,
      });
    } finally {
      res.off('close', onClientClose);
    }
  };

  app.post('/api/search-hotels', (req, res) => {
    void handleSearchHotels(req, res);
  });
  app.get('/api/search-hotels', (req, res) => {
    void handleSearchHotels(req, res);
  });

  app.post('/api/search-hotels/:workflowId/cancel', async (req: Request, res: Response) => {
    const workflowId = String(req.params.workflowId ?? '');
    if (!workflowId) {
      res.status(400).json({ error: 'workflowId is required' });
      return;
    }
    try {
      const client = await deps.getTemporalClient();
      const handle = client.workflow.getHandle(workflowId);
      await handle.cancel();
      res.json({ ok: true, workflowId, status: 'cancellation_requested' });
    } catch (err) {
      res.status(404).json({
        error: extractErrorMessage(err),
        workflowId,
      });
    }
  });

  return app;
}
