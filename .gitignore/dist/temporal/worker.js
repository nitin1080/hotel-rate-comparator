"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const worker_1 = require("@temporalio/worker");
const activities_1 = require("./activities");
const runtime_1 = require("./runtime");
async function runStandaloneWorker() {
    const address = process.env.TEMPORAL_ADDRESS ?? 'localhost:7233';
    const namespace = process.env.TEMPORAL_NAMESPACE ?? 'default';
    const supplierBaseUrl = process.env.SUPPLIER_BASE_URL ?? 'http://127.0.0.1:4000';
    const connection = await worker_1.NativeConnection.connect({ address });
    const worker = await worker_1.Worker.create({
        connection,
        namespace,
        taskQueue: runtime_1.TASK_QUEUE,
        workflowsPath: (0, runtime_1.resolveWorkflowsPath)(),
        activities: (0, activities_1.createActivities)(supplierBaseUrl),
    });
    console.log(`[Temporal Worker] Listening on task queue "${runtime_1.TASK_QUEUE}" at ${address} (namespace: ${namespace})`);
    const shutdown = async () => {
        worker.shutdown();
        await connection.close();
        process.exit(0);
    };
    process.on('SIGINT', () => void shutdown());
    process.on('SIGTERM', () => void shutdown());
    await worker.run();
}
if (require.main === module) {
    runStandaloneWorker().catch((err) => {
        console.error('[Temporal Worker] Fatal error:', err);
        process.exit(1);
    });
}
//# sourceMappingURL=worker.js.map