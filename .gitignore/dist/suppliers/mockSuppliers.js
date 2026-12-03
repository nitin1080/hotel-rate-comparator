"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.setMockSupplierBehavior = setMockSupplierBehavior;
exports.resetMockSupplierBehaviors = resetMockSupplierBehaviors;
exports.getAttemptCount = getAttemptCount;
exports.createMockSuppliersRouter = createMockSuppliersRouter;
const express_1 = require("express");
const dummyHotels_1 = require("../data/dummyHotels");
const customBehaviors = {
    A: {},
    B: {},
};
// Tracks attempt counts per requestId+supplier so "fail N times then succeed" is deterministic
const attemptCounters = new Map();
function setMockSupplierBehavior(supplier, behavior) {
    customBehaviors[supplier] = { ...behavior };
}
function resetMockSupplierBehaviors() {
    customBehaviors.A = {};
    customBehaviors.B = {};
    attemptCounters.clear();
}
function getAttemptCount(key) {
    return attemptCounters.get(key) ?? 0;
}
/**
 * Sleeps for `ms` milliseconds, resolving early if the HTTP request is aborted/closed.
 */
function abortableDelay(ms, req) {
    if (ms <= 0) {
        return Promise.resolve(false);
    }
    return new Promise((resolve) => {
        let settled = false;
        const timer = setTimeout(() => {
            if (!settled) {
                settled = true;
                req.off('close', onClose);
                resolve(false);
            }
        }, ms);
        const onClose = () => {
            if (!settled) {
                settled = true;
                clearTimeout(timer);
                resolve(true);
            }
        };
        req.on('close', onClose);
    });
}
function resolveScenarioBehavior(supplier, scenario, city) {
    const base = customBehaviors[supplier];
    if (Object.keys(base).length > 0) {
        return base;
    }
    const label = city.trim() || 'Demo City';
    switch (scenario) {
        case 'supplierA_cheaper':
            return supplier === 'A'
                ? {
                    delayMs: 60,
                    overrideHotels: [
                        { hotelId: 'a-cheap-1', name: `${label} Grand Plaza`, price: 110 },
                        { hotelId: 'a-cheap-2', name: `${label} Harbor Inn`, price: 145 },
                    ],
                }
                : {
                    delayMs: 90,
                    overrideHotels: [
                        { hotelId: 'b-exp-1', name: `${label} Grand Plaza`, price: 165 },
                        { hotelId: 'b-exp-2', name: `${label} City Suites`, price: 190 },
                    ],
                };
        case 'supplierB_cheaper':
            return supplier === 'A'
                ? {
                    delayMs: 80,
                    overrideHotels: [
                        { hotelId: 'a-exp-1', name: `${label} Skyline Hotel`, price: 175 },
                    ],
                }
                : {
                    delayMs: 70,
                    overrideHotels: [
                        { hotelId: 'b-cheap-1', name: `${label} Central Suites`, price: 105 },
                    ],
                };
        case 'same_rate':
            return supplier === 'A'
                ? {
                    delayMs: 60,
                    overrideHotels: [
                        { hotelId: 'a-tie-1', name: `${label} Meridian Hotel`, price: 150 },
                    ],
                }
                : {
                    delayMs: 60,
                    overrideHotels: [
                        { hotelId: 'b-tie-1', name: `${label} Meridian Hotel`, price: 150 },
                    ],
                };
        case 'supplierA_fails':
            return supplier === 'A'
                ? { failAlways: true, statusCode: 503, errorMessage: 'Supplier A service unavailable' }
                : {
                    delayMs: 75,
                    overrideHotels: [
                        { hotelId: 'b-ok-1', name: `${label} Crown Lodge`, price: 159 },
                    ],
                };
        case 'supplierB_fails':
            return supplier === 'B'
                ? { failAlways: true, statusCode: 500, errorMessage: 'Supplier B internal server error' }
                : {
                    delayMs: 75,
                    overrideHotels: [
                        { hotelId: 'a-ok-1', name: `${label} Regency Stay`, price: 149 },
                    ],
                };
        case 'both_fail':
            return {
                failAlways: true,
                statusCode: 502,
                errorMessage: `Supplier ${supplier} upstream gateway error`,
            };
        case 'supplierA_empty':
            return supplier === 'A'
                ? { empty: true, delayMs: 50 }
                : {
                    delayMs: 75,
                    overrideHotels: [
                        { hotelId: 'b-avail-1', name: `${label} Boutique Stay`, price: 140 },
                    ],
                };
        case 'supplierB_empty':
            return supplier === 'B'
                ? { empty: true, delayMs: 50 }
                : {
                    delayMs: 75,
                    overrideHotels: [
                        { hotelId: 'a-avail-1', name: `${label} Riverside Hotel`, price: 135 },
                    ],
                };
        case 'both_empty':
            return { empty: true, delayMs: 50 };
        case 'supplierA_slow':
            return supplier === 'A'
                ? { timeout: true, delayMs: 7000 }
                : {
                    delayMs: 80,
                    overrideHotels: [
                        { hotelId: 'b-fast-1', name: `${label} Express Comfort`, price: 142 },
                    ],
                };
        case 'supplierB_slow':
            return supplier === 'B'
                ? { timeout: true, delayMs: 7000 }
                : {
                    delayMs: 80,
                    overrideHotels: [
                        { hotelId: 'a-fast-1', name: `${label} Express Comfort`, price: 138 },
                    ],
                };
        case 'supplierA_fails_twice':
            return supplier === 'A'
                ? {
                    failTimes: 2,
                    statusCode: 500,
                    errorMessage: 'Supplier A transient failure',
                    overrideHotels: [
                        { hotelId: 'a-retry-1', name: `${label} Resilient Grand`, price: 120 },
                    ],
                }
                : {
                    delayMs: 80,
                    overrideHotels: [
                        { hotelId: 'b-steady-1', name: `${label} Steady Inn`, price: 165 },
                    ],
                };
        case 'default':
        default:
            return {
                delayMs: supplier === 'A' ? 90 : 120,
            };
    }
}
async function handleSupplierRequest(supplier, req, res) {
    const source = req.method === 'GET' ? req.query : req.body;
    const city = String(source?.city ?? '');
    const checkIn = String(source?.checkIn ?? '');
    const checkOut = String(source?.checkOut ?? '');
    const scenario = source?.scenario;
    const requestId = String(source?.requestId ?? 'global');
    const behavior = resolveScenarioBehavior(supplier, scenario, city);
    const counterKey = `${requestId}:${supplier}`;
    const attempt = (attemptCounters.get(counterKey) ?? 0) + 1;
    attemptCounters.set(counterKey, attempt);
    const delayMs = behavior.timeout ? Math.max(behavior.delayMs ?? 7000, 5500) : behavior.delayMs ?? 0;
    if (delayMs > 0) {
        const aborted = await abortableDelay(delayMs, req);
        if (aborted || res.writableEnded) {
            return;
        }
    }
    if (behavior.failAlways) {
        res.status(behavior.statusCode ?? 500).json({
            error: behavior.errorMessage ?? `Supplier ${supplier} failed`,
            supplier: `Supplier ${supplier}`,
        });
        return;
    }
    if (behavior.failTimes && attempt <= behavior.failTimes) {
        res.status(behavior.statusCode ?? 500).json({
            error: `${behavior.errorMessage ?? `Supplier ${supplier} transient error`} (attempt ${attempt})`,
            supplier: `Supplier ${supplier}`,
            attempt,
        });
        return;
    }
    if (behavior.empty) {
        res.json([]);
        return;
    }
    const hotels = behavior.overrideHotels ?? (0, dummyHotels_1.getDummyHotelsForCity)(city, supplier, checkIn, checkOut);
    res.json(hotels);
}
function createMockSuppliersRouter() {
    const router = (0, express_1.Router)();
    router.get('/supplierA/hotels', (req, res) => {
        void handleSupplierRequest('A', req, res);
    });
    router.post('/supplierA/hotels', (req, res) => {
        void handleSupplierRequest('A', req, res);
    });
    router.get('/supplierB/hotels', (req, res) => {
        void handleSupplierRequest('B', req, res);
    });
    router.post('/supplierB/hotels', (req, res) => {
        void handleSupplierRequest('B', req, res);
    });
    return router;
}
//# sourceMappingURL=mockSuppliers.js.map