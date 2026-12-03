"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TASK_QUEUE = void 0;
exports.resolveWorkflowsPath = resolveWorkflowsPath;
exports.startTemporalRuntime = startTemporalRuntime;
const client_1 = require("@temporalio/client");
const testing_1 = require("@temporalio/testing");
const worker_1 = require("@temporalio/worker");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const activities_1 = require("./activities");
exports.TASK_QUEUE = 'hotel-rate-comparator-queue';
function resolveWorkflowsPath() {
    const jsPath = path_1.default.resolve(__dirname, 'workflows.js');
    if (fs_1.default.existsSync(jsPath)) {
        return jsPath;
    }
    return path_1.default.resolve(__dirname, 'workflows.ts');
}
/**
 * Starts a Temporal Worker + Client.
 * - If TEMPORAL_MODE=external or an external Temporal Server is reachable at TEMPORAL_ADDRESS,
 *   connects to it and runs a Worker.
 * - Otherwise, launches a real local Temporal Server via TestWorkflowEnvironment.createLocal()
 *   so the full Temporal workflow engine works out of the box without external setup.
 */
async function startTemporalRuntime(options) {
    const mode = options?.mode ??
        (process.env.TEMPORAL_MODE ?? 'auto');
    const address = options?.temporalAddress ?? process.env.TEMPORAL_ADDRESS ?? 'localhost:7233';
    const namespace = process.env.TEMPORAL_NAMESPACE ?? 'default';
    const workflowsPath = resolveWorkflowsPath();
    const activities = (0, activities_1.createActivities)(options?.supplierBaseUrl);
    if (mode !== 'embedded') {
        try {
            const connection = await client_1.Connection.connect({ address });
            const nativeConnection = await worker_1.NativeConnection.connect({ address });
            const client = new client_1.Client({ connection, namespace });
            const worker = await worker_1.Worker.create({
                connection: nativeConnection,
                namespace,
                taskQueue: exports.TASK_QUEUE,
                workflowsPath,
                activities,
            });
            const runPromise = worker.run();
            runPromise.catch((err) => {
                console.error('[Temporal Worker] Stopped with error:', err);
            });
            return {
                client,
                mode: 'external',
                shutdown: async () => {
                    worker.shutdown();
                    await runPromise.catch(() => undefined);
                    await nativeConnection.close();
                    await connection.close();
                },
            };
        }
        catch (err) {
            if (mode === 'external') {
                throw err;
            }
            console.warn(`[Temporal] External server at ${address} unavailable; starting embedded local Temporal Server...`);
        }
    }
    const testEnv = await testing_1.TestWorkflowEnvironment.createLocal();
    const worker = await worker_1.Worker.create({
        connection: testEnv.nativeConnection,
        taskQueue: exports.TASK_QUEUE,
        workflowsPath: path_1.default.resolve(workflowsPath),
        activities,
    });
    const runPromise = worker.run();
    runPromise.catch((err) => {
        console.error('[Embedded Temporal Worker] Stopped with error:', err);
    });
    return {
        client: testEnv.client,
        mode: 'embedded',
        shutdown: async () => {
            worker.shutdown();
            await runPromise.catch(() => undefined);
            await testEnv.teardown();
        },
    };
}
//# sourceMappingURL=runtime.js.map