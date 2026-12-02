/**
 * Cloudflare Quick Tunnel helper for `discord0 dev --tunnel`.
 *
 * Starts `cloudflared tunnel --url` through `bun x`, waits until cloudflared
 * prints a trycloudflare.com URL and registers a tunnel connection, and
 * prints the /interactions endpoint.
 */

const QUICK_TUNNEL_URL = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;
const TUNNEL_CONNECTED = /Registered tunnel connection/;
const DEFAULT_TIMEOUT_MS = 30_000;

export function parseQuickTunnelUrl(text: string): string | undefined {
  return text.match(QUICK_TUNNEL_URL)?.[0];
}

export function tunnelIsConnected(text: string): boolean {
  return TUNNEL_CONNECTED.test(text);
}

export function tunnelHint() {
  return "Tip: discord0 dev --tunnel starts an HTTPS tunnel for the Developer Portal.";
}

export function tunnelInstallInstructions(localUrl: string) {
  return `Could not start a tunnel. Install cloudflared (https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/), or run:
  bun x cloudflared tunnel --url ${localUrl}`;
}

export type TunnelProcess = {
  stdout: ReadableStream<Uint8Array> | null;
  stderr: ReadableStream<Uint8Array> | null;
  exited: Promise<number>;
  kill(signal?: number | NodeJS.Signals): void;
};

export type StartQuickTunnelOptions = {
  /** Replaces the process spawn, for tests (default: `bun x cloudflared tunnel --url <origin>`). */
  spawn?: (command: string[]) => TunnelProcess;
  timeoutMs?: number;
  interactionsPath?: string;
  log?: (message: string) => void;
  error?: (message: string) => void;
};

function defaultSpawn(command: string[]): TunnelProcess {
  return Bun.spawn(command, {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
}

async function waitForUrl(
  child: TunnelProcess,
  timeoutMs: number,
): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    let settled = false;
    let output = "";
    const decoder = new TextDecoder();

    const finish = (error?: Error, url?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(url!);
    };

    const timer = setTimeout(() => {
      finish(
        new Error(
          `Timed out waiting for cloudflared to print a tunnel URL (${timeoutMs / 1000}s).`,
        ),
      );
    }, timeoutMs);
    timer.unref?.();

    const consider = () => {
      const url = parseQuickTunnelUrl(output);
      // URL appears before the edge connection; wait so Discord can reach it.
      if (url && tunnelIsConnected(output)) finish(undefined, url);
    };

    const ingest = async (stream: ReadableStream<Uint8Array> | null) => {
      if (!stream) return;
      for await (const chunk of stream) {
        if (settled) return;
        output += decoder.decode(chunk, { stream: true });
        consider();
      }
      if (settled) return;
      output += decoder.decode();
      consider();
    };

    void ingest(child.stderr);
    void ingest(child.stdout);

    void child.exited.then((code) => {
      const url = parseQuickTunnelUrl(output);
      if (url && tunnelIsConnected(output)) finish(undefined, url);
      else
        finish(
          new Error(
            code === 0
              ? "cloudflared exited before the tunnel was ready."
              : `cloudflared exited with code ${code} before the tunnel was ready.`,
          ),
        );
    });
  });
}

/**
 * Start a Quick Tunnel to `localOrigin`. Returns the public origin and a stop
 * function. When cloudflared can't start, or no tunnel is ready within
 * `timeoutMs` (default: 30 seconds), it prints install instructions and
 * returns `undefined`, and the local server keeps running.
 */
export async function startQuickTunnel(
  localOrigin: string | URL,
  {
    spawn = defaultSpawn,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    log = console.log,
    interactionsPath = "/interactions",
    error = console.error,
  }: StartQuickTunnelOptions = {},
): Promise<{ url: string; stop: () => void } | undefined> {
  const origin =
    typeof localOrigin === "string" ? localOrigin : localOrigin.origin;
  const command = [
    process.execPath,
    "x",
    "cloudflared",
    "tunnel",
    "--url",
    origin,
  ];
  let child: TunnelProcess;
  try {
    child = spawn(command);
  } catch {
    error(tunnelInstallInstructions(origin));
    return undefined;
  }

  const stop = () => {
    try {
      child.kill();
    } catch {
      // Already exited.
    }
  };

  try {
    const url = await waitForUrl(child, timeoutMs);
    log(
      `Tunnel ready. Paste this Interactions Endpoint URL into the Developer Portal:\n  ${new URL(interactionsPath, url).href}`,
    );
    return { url, stop };
  } catch (cause) {
    stop();
    error(
      `${cause instanceof Error ? cause.message : String(cause)}\n${tunnelInstallInstructions(origin)}`,
    );
    return undefined;
  }
}
