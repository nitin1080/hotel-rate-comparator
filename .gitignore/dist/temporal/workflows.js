"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_SUPPLIER_TIMEOUT_MS = void 0;
exports.hotelRateComparatorWorkflow = hotelRateComparatorWorkflow;
const workflow_1 = require("@temporalio/workflow");
const comparison_1 = require("./comparison");
exports.DEFAULT_SUPPLIER_TIMEOUT_MS = 5000;
const { fetchSupplierAHotels, fetchSupplierBHotels } = (0, workflow_1.proxyActivities)({
    startToCloseTimeout: '10 seconds',
    cancellationType: workflow_1.ActivityCancellationType.TRY_CANCEL,
    retry: {
        maximumAttempts: 3,
        initialInterval: '100ms',
        backoffCoefficient: 2,
        maximumInterval: '1s',
    },
});
async function fetchSupplierWithTimeout(supplier, activityCall, timeoutMs) {
    const activityScope = new workflow_1.CancellationScope();
    const timerScope = new workflow_1.CancellationScope();
    let timedOut = false;
    const activityPromise = activityScope.run(activityCall);
    const timeoutPromise = timerScope
        .run(() => (0, workflow_1.sleep)(timeoutMs))
        .then(() => {
        timedOut = true;
        activityScope.cancel();
    })
        .catch((err) => {
        if (!(0, workflow_1.isCancellation)(err)) {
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
    }
    catch (err) {
        timerScope.cancel();
        if ((0, workflow_1.isCancellation)(err)) {
            if (workflow_1.CancellationScope.current().consideredCancelled) {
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
    }
    finally {
        await timeoutPromise.catch(() => undefined);
    }
}
async function hotelRateComparatorWorkflow(input) {
    const timeoutMs = input.supplierTimeoutMs ?? exports.DEFAULT_SUPPLIER_TIMEOUT_MS;
    const activityInput = {
        city: input.city,
        checkIn: input.checkIn,
        checkOut: input.checkOut,
        scenario: input.scenario,
        requestId: input.requestId,
        supplierBaseUrl: input.supplierBaseUrl,
    };
    // Call Supplier A and Supplier B in parallel
    const [outcomeA, outcomeB] = await Promise.all([
        fetchSupplierWithTimeout('Supplier A', () => fetchSupplierAHotels(activityInput), timeoutMs),
        fetchSupplierWithTimeout('Supplier B', () => fetchSupplierBHotels(activityInput), timeoutMs),
    ]);
    try {
        return (0, comparison_1.selectBestHotelRate)({
            city: input.city,
            checkIn: input.checkIn,
            checkOut: input.checkOut,
            outcomeA,
            outcomeB,
        });
    }
    catch (err) {
        const message = err instanceof Error ? err.message : 'Both suppliers failed';
        throw workflow_1.ApplicationFailure.nonRetryable(message, 'ALL_SUPPLIERS_FAILED');
    }
}
//# sourceMappingURL=workflows.js.map