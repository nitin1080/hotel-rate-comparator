import http from 'http';
import { AddressInfo } from 'net';
import { createApp } from './server';
import { startTemporalRuntime } from './temporal/runtime';

export async function bootstrap(): Promise<{
  server: http.Server;
  port: number;
  shutdown: () => Promise<void>;
}> {
  const port = Number(process.env.PORT ?? 4000);
  let activePort = port;
  let temporalRuntime: Awaited<ReturnType<typeof startTemporalRuntime>> | null = null;
  let resolveReady!: () => void;
  let rejectReady!: (err: unknown) => void;
  const readyPromise = new Promise<void>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });

  const app = createApp({
    getTemporalClient: async () => {
      await readyPromise;
      if (!temporalRuntime) {
        throw new Error('Temporal runtime is not initialized yet');
      }
      return temporalRuntime.client;
    },
    isReady: () => temporalRuntime !== null,
    getSupplierBaseUrl: () =>
      process.env.SUPPLIER_BASE_URL ?? `http://127.0.0.1:${activePort}`,
  });

  const server = http.createServer(app);

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => {
      const addr = server.address() as AddressInfo;
      activePort = addr.port;
      resolve();
    });
  });

  const supplierBaseUrl =
    process.env.SUPPLIER_BASE_URL ?? `http://127.0.0.1:${activePort}`;

  try {
    temporalRuntime = await startTemporalRuntime({ supplierBaseUrl });
    resolveReady();
  } catch (err) {
    rejectReady(err);
    throw err;
  }

  console.log(
    `[Backend] HTTP server listening on http://localhost:${activePort} (Temporal mode: ${temporalRuntime.mode})`
  );

  const shutdown = async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (temporalRuntime) {
      await temporalRuntime.shutdown();
    }
  };

  return { server, port: activePort, shutdown };
}

if (require.main === module) {
  let shutdownFn: (() => Promise<void>) | undefined;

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
    } else {
      process.exit(0);
    }
  };

  process.on('SIGINT', handleSignal);
  process.on('SIGTERM', handleSignal);
}
