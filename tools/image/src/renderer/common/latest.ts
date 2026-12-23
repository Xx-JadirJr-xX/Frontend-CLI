/**
 * Runs one request at a time. While one runs, only the last of the others waits: the ones in
 * between are of no use to anyone. `done` gets each result, and whether another one is coming.
 */
export function latestOnly<Request, Result>(run: (request: Request) => Promise<Result>, done: (request: Request, result: Result, more: boolean) => void, fail: (error: unknown, more: boolean) => void): { ask: (request: Request) => void; stop: () => void } {
  let waiting: { request: Request } | null = null;
  let running = false;
  let stopped = false;
  const next = async () => {
    running = true;
    while (waiting && !stopped) {
      const { request } = waiting;
      waiting = null;
      try {
        const result = await run(request);
        if (!stopped) done(request, result, waiting !== null);
      } catch (error) {
        if (!stopped) fail(error, waiting !== null);
      }
    }
    running = false;
  };
  return {
    ask(request) {
      waiting = { request };
      if (!running) void next();
    },
    stop() {
      stopped = true;
    },
  };
}
