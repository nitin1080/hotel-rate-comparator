import { NativeConnection, Worker } from '@temporalio/worker';
import { createActivities } from './activities';
import { resolveWorkflowsPath, TASK_QUEUE } from './runtime';

async function runStandaloneWorker(): Promise<void> {
  const address = process.env.TEMPORAL_ADDRESS ?? 'localhost:7233';
  const namespace = process.env.TEMPORAL_NAMESPACE ?? 'default';
  const supplierBaseUrl = process.env.SUPPLIER_BASE_URL ?? 'http://127.0.0.1:4000';

  const connection = await NativeConnection.connect({ address });
  const worker = await Worker.create({
    connection,
    namespace,
    taskQueue: TASK_QUEUE,
    workflowsPath: resolveWorkflowsPath(),
    activities: createActivities(supplierBaseUrl),
  });

  console.log(
    `[Temporal Worker] Listening on task queue "${TASK_QUEUE}" at ${address} (namespace: ${namespace})`
  );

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
