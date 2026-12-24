import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

let server: Server;
let reply: (res: ServerResponse) => void;

beforeAll(async () => {
  server = createServer((_, res) => reply(res));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  vi.stubEnv("OPENAI_API_KEY", "test-key");
  vi.stubEnv("OPENAI_BASE_URL", `http://127.0.0.1:${port}/v1`);
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
  vi.unstubAllEnvs();
});

async function timeCall() {
  const { chatJSON } = await import("./openai");
  const startedAt = Date.now();
  await expect(
    chatJSON({
      system: "s",
      user: "u",
      schema: z.object({}),
      signal: AbortSignal.timeout(500),
    }),
  ).rejects.toThrow(/abort/i);
  return Date.now() - startedAt;
}

describe("chatJSON with a deadline", () => {
  it("gives up on a provider that never answers", async () => {
    reply = () => {};
    expect(await timeCall()).toBeLessThan(2000);
  });

  it("does not sit out a rate limit's retry-after", async () => {
    reply = (res) => res.writeHead(429, { "retry-after": "60" }).end("{}");
    expect(await timeCall()).toBeLessThan(2000);
  });
});
