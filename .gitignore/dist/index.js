"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.bootstrap = bootstrap;
const http_1 = __importDefault(require("http"));
const server_1 = require("./server");
const runtime_1 = require("./temporal/runtime");
async function bootstrap() {
    const port = Number(process.env.PORT ?? 4000);
    let activePort = port;
    let temporalRuntime = null;
    let resolveReady;
    let rejectReady;
    const readyPromise = new Promise((resolve, reject) => {
        resolveReady = resolve;
        rejectReady = reject;
    });
    const app = (0, server_1.createApp)({
        getTemporalClient: async () => {
            await readyPromise;
            if (!temporalRuntime) {
                throw new Error('Temporal runtime is not initialized yet');
            }
            return temporalRuntime.client;
        },
        isReady: () => temporalRuntime !== null,
        getSupplierBaseUrl: () => process.env.SUPPLIER_BASE_URL ?? `http://127.0.0.1:${activePort}`,
    });
    const server = http_1.default.createServer(app);
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, () => {
            const addr = server.address();
            activePort = addr.port;
            resolve();
        });
    });
    const supplierBaseUrl = process.env.SUPPLIER_BASE_URL ?? `http://127.0.0.1:${activePort}`;
    try {
        temporalRuntime = await (0, runtime_1.startTemporalRuntime)({ supplierBaseUrl });
        resolveReady();
    }
    catch (err) {
        rejectReady(err);
        throw err;
    }
    console.log(`[Backend] HTTP server listening on http://localhost:${activePort} (Temporal mode: ${temporalRuntime.mode})`);
    const shutdown = async () => {
        await new Promise((resolve) => server.close(() => resolve()));
        if (temporalRuntime) {
            await temporalRuntime.shutdown();
        }
    };
    return { server, port: activePort, shutdown };
}
if (require.main === module) {
    let shutdownFn;
    bootstrap()
        .then(({ shutdown }) => {
        shutdownFn = shutdown;
    })
        .catch((err) => {
        console.error('[Backend] Failed to start:', err);
        process.exit(1);
    });
    const handleSignal = () => {
        if (shutdownFn) {
            void shutdownFn().finally(() => process.exit(0));
        }
        else {
            process.exit(0);
        }
    };
    process.on('SIGINT', handleSignal);
    process.on('SIGTERM', handleSignal);
}
//# sourceMappingURL=index.js.map