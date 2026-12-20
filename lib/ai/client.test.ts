import Anthropic from "@anthropic-ai/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// getAiClient keeps its real client in a module variable: load a fresh module per test.
async function load() {
  vi.resetModules();
  return (await import("./client")).getAiClient;
}

let errorSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key-not-real");
  vi.stubEnv("AI_MOCK", "1");
  vi.stubEnv("VERCEL_ENV", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  errorSpy.mockRestore();
});

describe("getAiClient", () => {
  it("returns the mock with AI_MOCK=1 outside production", async () => {
    vi.stubEnv("NODE_ENV", "test");
    const client = (await load())();
    expect(client).not.toBeInstanceOf(Anthropic);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("never returns the mock when NODE_ENV is production: logs an error and uses the real client", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const client = (await load())();
    expect(client).toBeInstanceOf(Anthropic);
    expect(JSON.stringify(errorSpy.mock.calls)).toContain("AI_MOCK");
  });

  it("never returns the mock on a Vercel production deployment", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("VERCEL_ENV", "production");
    const client = (await load())();
    expect(client).toBeInstanceOf(Anthropic);
    expect(JSON.stringify(errorSpy.mock.calls)).toContain("AI_MOCK");
  });

  it("uses the real client when AI_MOCK is empty", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("AI_MOCK", "");
    expect((await load())()).toBeInstanceOf(Anthropic);
  });
});
