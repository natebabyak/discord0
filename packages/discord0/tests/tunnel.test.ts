import { describe, expect, test } from "bun:test";
import { ReadableStream } from "node:stream/web";

import {
  parseQuickTunnelUrl,
  startQuickTunnel,
  tunnelHint,
  tunnelInstallInstructions,
  type TunnelProcess,
} from "../bin/tunnel";

function streamOf(
  ...chunks: Array<string | { text: string; delayMs: number }>
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      for (const chunk of chunks) {
        if (typeof chunk === "string")
          controller.enqueue(encoder.encode(chunk));
        else {
          await Bun.sleep(chunk.delayMs);
          controller.enqueue(encoder.encode(chunk.text));
        }
      }
      controller.close();
    },
  });
}

function fakeProcess({
  stderr = "",
  stderrChunks,
  stdout = "",
  exitCode = 0,
  exitAfterMs = 0,
  kill = () => {},
}: {
  stderr?: string;
  stderrChunks?: Array<string | { text: string; delayMs: number }>;
  stdout?: string;
  exitCode?: number;
  exitAfterMs?: number;
  kill?: () => void;
}): TunnelProcess {
  return {
    stdout: stdout ? streamOf(stdout) : streamOf(),
    stderr: streamOf(...(stderrChunks ?? (stderr ? [stderr] : []))),
    exited: new Promise((resolve) =>
      setTimeout(() => resolve(exitCode), exitAfterMs),
    ),
    kill,
  };
}

describe("parseQuickTunnelUrl", () => {
  test("extracts the trycloudflare.com origin from cloudflared logs", () => {
    expect(
      parseQuickTunnelUrl(
        "INF |  https://rare-lake-abc123.trycloudflare.com  |",
      ),
    ).toBe("https://rare-lake-abc123.trycloudflare.com");
    expect(parseQuickTunnelUrl("no tunnel here")).toBeUndefined();
  });
});

describe("startQuickTunnel", () => {
  test("prints the /interactions URL when cloudflared reports a quick tunnel", async () => {
    const logs: string[] = [];
    const errors: string[] = [];
    let killed = false;
    const result = await startQuickTunnel("http://127.0.0.1:3000", {
      spawn: (command) => {
        expect(command).toEqual([
          process.execPath,
          "x",
          "cloudflared",
          "tunnel",
          "--url",
          "http://127.0.0.1:3000",
        ]);
        return fakeProcess({
          stderr:
            "Thank you for trying Cloudflare Tunnel.\nhttps://demo-tunnel.trycloudflare.com\nRegistered tunnel connection connIndex=0\n",
          exitAfterMs: 50,
          kill: () => {
            killed = true;
          },
        });
      },
      log: (message) => logs.push(message),
      error: (message) => errors.push(message),
    });
    expect(errors).toEqual([]);
    expect(result?.url).toBe("https://demo-tunnel.trycloudflare.com");
    expect(logs.join("\n")).toContain(
      "https://demo-tunnel.trycloudflare.com/interactions",
    );
    result?.stop();
    expect(killed).toBe(true);
  });

  test("is non-fatal when spawn fails, and prints install instructions", async () => {
    const errors: string[] = [];
    const result = await startQuickTunnel("http://127.0.0.1:3000", {
      spawn: () => {
        throw new Error("ENOENT");
      },
      error: (message) => errors.push(message),
    });
    expect(result).toBeUndefined();
    expect(errors.join("\n")).toContain(
      tunnelInstallInstructions("http://127.0.0.1:3000"),
    );
  });

  test("is non-fatal when cloudflared exits before printing a URL", async () => {
    const errors: string[] = [];
    const result = await startQuickTunnel("http://127.0.0.1:3000", {
      spawn: () =>
        fakeProcess({
          stderr: "failed to request quick Tunnel\n",
          exitCode: 1,
        }),
      error: (message) => errors.push(message),
      timeoutMs: 1000,
    });
    expect(result).toBeUndefined();
    expect(errors.join("\n")).toContain("exited with code 1");
    expect(errors.join("\n")).toContain("bun x cloudflared tunnel --url");
  });

  test("waits for a registered connection before treating the tunnel as ready", async () => {
    const logs: string[] = [];
    const result = await startQuickTunnel("http://127.0.0.1:3000", {
      spawn: () =>
        fakeProcess({
          stderrChunks: [
            "https://later.trycloudflare.com\n",
            { text: "Registered tunnel connection connIndex=0\n", delayMs: 30 },
          ],
          exitAfterMs: 200,
        }),
      log: (message) => logs.push(message),
      error: (message) => logs.push(`err:${message}`),
    });
    expect(result?.url).toBe("https://later.trycloudflare.com");
    expect(logs.join("\n")).toContain("Tunnel ready");
  });

  test("times out when no URL appears", async () => {
    const errors: string[] = [];
    let killed = false;
    const result = await startQuickTunnel("http://127.0.0.1:3000", {
      spawn: () =>
        fakeProcess({
          stderr: "still starting…\n",
          exitAfterMs: 5000,
          kill: () => {
            killed = true;
          },
        }),
      error: (message) => errors.push(message),
      timeoutMs: 50,
    });
    expect(result).toBeUndefined();
    expect(errors.join("\n")).toContain("Timed out");
    expect(killed).toBe(true);
  });
});

describe("tunnel copy", () => {
  test("hint and install instructions stay actionable", () => {
    expect(tunnelHint()).toContain("dev --tunnel");
    expect(tunnelInstallInstructions("http://127.0.0.1:3000")).toContain(
      "http://127.0.0.1:3000",
    );
  });
});
