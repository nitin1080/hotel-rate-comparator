"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.fetchSupplierBHotels = exports.fetchSupplierAHotels = void 0;
exports.createActivities = createActivities;
const activity_1 = require("@temporalio/activity");
async function fetchFromSupplierEndpoint(endpointPath, supplierLabel, input) {
    const ctx = activity_1.Context.current();
    const baseUrl = input.supplierBaseUrl ?? process.env.SUPPLIER_BASE_URL ?? 'http://127.0.0.1:4000';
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
        }
        catch {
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
                const body = (await response.json());
                if (body?.error) {
                    message = body.error;
                }
            }
            catch {
                // Ignore JSON parse error on error response
            }
            throw new Error(message);
        }
        const data = (await response.json());
        return Array.isArray(data) ? data : [];
    }
    catch (err) {
        if (ctx.cancellationSignal.aborted) {
            throw new activity_1.CancelledFailure(`${supplierLabel} activity cancelled`);
        }
        throw err;
    }
    finally {
        clearInterval(heartbeatInterval);
    }
}
function createActivities(defaultBaseUrl) {
    return {
        async fetchSupplierAHotels(input) {
            return fetchFromSupplierEndpoint('/supplierA/hotels', 'Supplier A', {
                ...input,
                supplierBaseUrl: input.supplierBaseUrl ?? defaultBaseUrl,
            });
        },
        async fetchSupplierBHotels(input) {
            return fetchFromSupplierEndpoint('/supplierB/hotels', 'Supplier B', {
                ...input,
                supplierBaseUrl: input.supplierBaseUrl ?? defaultBaseUrl,
            });
        },
    };
}
_a = createActivities(), exports.fetchSupplierAHotels = _a.fetchSupplierAHotels, exports.fetchSupplierBHotels = _a.fetchSupplierBHotels;
//# sourceMappingURL=activities.js.map