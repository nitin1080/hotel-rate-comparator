"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createApp = createApp;
const client_1 = require("@temporalio/client");
const workflow_1 = require("@temporalio/workflow");
const cors_1 = __importDefault(require("cors"));
const express_1 = __importDefault(require("express"));
const crypto_1 = __importDefault(require("crypto"));
const dummyHotels_1 = require("./data/dummyHotels");
const mockSuppliers_1 = require("./suppliers/mockSuppliers");
const runtime_1 = require("./temporal/runtime");
function extractErrorMessage(err) {
    if (err instanceof client_1.WorkflowFailedError) {
        const cause = err.cause;
        return cause?.message || err.message;
    }
    if (err instanceof Error) {
        return err.message;
    }
    return String(err);
}
function isWorkflowCancelledError(err) {
    if (err instanceof client_1.WorkflowFailedError && err.cause) {
        return (0, workflow_1.isCancellation)(err.cause) || err.cause.name === 'CancelledFailure';
    }
    return (0, workflow_1.isCancellation)(err);
}
function createApp(deps) {
    const app = (0, express_1.default)();
    app.use((0, cors_1.default)());
    app.use(express_1.default.json());
    app.get('/api/health', (_req, res) => {
        if (deps.isReady && !deps.isReady()) {
            res.status(503).json({ status: 'starting', service: 'hotel-rate-comparator-backend' });
            return;
        }
        res.json({ status: 'ok', service: 'hotel-rate-comparator-backend' });
    });
    app.get('/api/cities', (_req, res) => {
        res.json({ cities: (0, dummyHotels_1.getAvailableCities)() });
    });
    // Mock supplier API endpoints: /supplierA/hotels and /supplierB/hotels
    app.use('/', (0, mockSuppliers_1.createMockSuppliersRouter)());
    // Optional mock-behavior control endpoints for automated tests or manual testing
    app.post('/api/mock-config/:supplier', (req, res) => {
        const supplierParam = String(req.params.supplier ?? '').toUpperCase();
        if (supplierParam !== 'A' && supplierParam !== 'B') {
            res.status(400).json({ error: 'Supplier must be A or B' });
            return;
        }
        (0, mockSuppliers_1.setMockSupplierBehavior)(supplierParam, req.body);
        res.json({ ok: true, supplier: supplierParam });
    });
    app.post('/api/mock-config/reset', (_req, res) => {
        (0, mockSuppliers_1.resetMockSupplierBehaviors)();
        res.json({ ok: true });
    });
    const handleSearchHotels = async (req, res) => {
        const source = req.method === 'GET' ? req.query : req.body;
        const city = typeof source?.city === 'string' ? source.city.trim() : '';
        const checkIn = typeof source?.checkIn === 'string' ? source.checkIn.trim() : '';
        const checkOut = typeof source?.checkOut === 'string' ? source.checkOut.trim() : '';
        const scenario = typeof source?.scenario === 'string'
            ? source.scenario
            : undefined;
        const clientRequestId = typeof source?.requestId === 'string' && source.requestId.trim()
            ? source.requestId.trim()
            : crypto_1.default.randomUUID();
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
        const payload = {
            city,
            checkIn,
            checkOut,
            scenario,
            requestId: clientRequestId,
            supplierBaseUrl: deps.getSupplierBaseUrl(),
            supplierTimeoutMs: deps.defaultSupplierTimeoutMs,
        };
        let finished = false;
        const handle = await client.workflow.start('hotelRateComparatorWorkflow', {
            taskQueue: runtime_1.TASK_QUEUE,
            workflowId,
            args: [payload],
        });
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
        }
        catch (err) {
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
        }
        finally {
            res.off('close', onClientClose);
        }
    };
    app.post('/api/search-hotels', (req, res) => {
        void handleSearchHotels(req, res);
    });
    app.get('/api/search-hotels', (req, res) => {
        void handleSearchHotels(req, res);
    });
    app.post('/api/search-hotels/:workflowId/cancel', async (req, res) => {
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
        }
        catch (err) {
            res.status(404).json({
                error: extractErrorMessage(err),
                workflowId,
            });
        }
    });
    return app;
}
//# sourceMappingURL=server.js.map