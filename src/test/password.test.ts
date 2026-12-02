import { describe, expect, it } from "vitest";
import { breachCount, validateNewPassword } from "@/lib/password";

// SHA-1("password") = 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8
const rangeResponse = (body: string, ok = true) =>
  (async () => new Response(body, { status: ok ? 200 : 503 })) as unknown as typeof fetch;

describe("leaked password protection", () => {
  it("rejects short passwords before any network call", async () => {
    let called = false;
    const fetcher = (async () => { called = true; return new Response(""); }) as unknown as typeof fetch;
    expect(await validateNewPassword("short", fetcher)).toMatch(/at least 8/);
    expect(called).toBe(false);
  });

  it("only sends the 5-character hash prefix", async () => {
    let requested = "";
    const fetcher = (async (url: string) => { requested = url; return new Response(""); }) as unknown as typeof fetch;
    await breachCount("password", fetcher);
    expect(requested).toBe("https://api.pwnedpasswords.com/range/5BAA6");
  });

  it("rejects a breached password", async () => {
    const fetcher = rangeResponse("0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n1E4C9B93F3F0682250B6CF8331B7EE68FD8:9545824\r\n");
    expect(await validateNewPassword("password", fetcher)).toMatch(/data breach/);
  });

  it("accepts a password that is not in the breach list", async () => {
    const fetcher = rangeResponse("0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n");
    expect(await validateNewPassword("password", fetcher)).toBeNull();
  });

  it("does not lock people out when the breach service is unreachable", async () => {
    expect(await validateNewPassword("password", rangeResponse("", false))).toBeNull();
  });
});
