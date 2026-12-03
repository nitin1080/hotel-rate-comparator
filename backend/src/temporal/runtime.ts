import { Client, Connection } from '@temporalio/client';
import { TestWorkflowEnvironment } from '@temporalio/testing';
import { NativeConnection, Worker } from '@temporalio/worker';
import fs from 'fs';
import path from 'path';
import { createActivities } from './activities';

export const TASK_QUEUE = 'hotel-rate-comparator-queue';

export function resolveWorkflowsPath(): string {
  const jsPath = path.resolve(__dirname, 'workflows.js');
  if (fs.existsSync(jsPath)) {
    return jsPath;
  }
  return path.resolve(__dirname, 'workflows.ts');
}

export interface TemporalRuntime {
  client: Client;
  mode: 'external' | 'embedded';
  shutdown: () => Promise<void>;
}

/**
 * Starts a Temporal Worker + Client.
 * - If TEMPORAL_MODE=external or an external Temporal Server is reachable at TEMPORAL_ADDRESS,
 *   connects to it and runs a Worker.
 * - Otherwise, launches a real local Temporal Server via TestWorkflowEnvironment.createLocal()
 *   so the full Temporal workflow engine works out of the box without external setup.
 */
export async function startTemporalRuntime(options?: {
  supplierBaseUrl?: string;
  temporalAddress?: string;
  mode?: 'auto' | 'external' | 'embedded';
}): Promise<TemporalRuntime> {
  const mode =
    options?.mode ??
    ((process.env.TEMPORAL_MODE as 'auto' | 'external' | 'embedded' | undefined) ?? 'auto');
  const address = options?.temporalAddress ?? process.env.TEMPORAL_ADDRESS ?? 'localhost:7233';
  const namespace = process.env.TEMPORAL_NAMESPACE ?? 'default';
  const workflowsPath = resolveWorkflowsPath();
  const activities = createActivities(options?.supplierBaseUrl);

  if (mode !== 'embedded') {
    try {
      const connection = await Connection.connect({ address });
      const nativeConnection = await NativeConnection.connect({ address });
      const client = new Client({ connection, namespace });
      const worker = await Worker.create({
        connection: nativeConnection,
        namespace,
        taskQueue: TASK_QUEUE,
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
    } catch (err) {
      if (mode === 'external') {
        throw err;
      }
      console.warn(
        `[Temporal] External server at ${address} unavailable; starting embedded local Temporal Server...`
      );
    }
  }

  const testEnv = await TestWorkflowEnvironment.createLocal();
  const worker = await Worker.create({
    connection: testEnv.nativeConnection,
    taskQueue: TASK_QUEUE,
    workflowsPath: path.resolve(workflowsPath),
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
