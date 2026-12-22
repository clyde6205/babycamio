import { describe, expect, it } from "vitest";
import { parseAccess } from "@/hooks/use-access";
import { isTrialOpenPath } from "@/components/TrialGate";
import { ADSENSE_CLIENT_RE } from "@/lib/adsense";

describe("60-day free trial", () => {
  it("reads the server's status", () => {
    const a = parseAccess({ pro: false, admin: false, locked: true, trial_days: 60, days_left: 0, trial_ends_at: "2027-02-19T17:32:34Z" });
    expect(a.locked).toBe(true);
    expect(a.daysLeft).toBe(0);
    expect(a.trialEndsAt?.toISOString()).toBe("2027-02-19T17:32:34.000Z");
  });

  it("never locks when the status is missing", () => {
    expect(parseAccess(null).locked).toBe(false);
  });

  it("keeps upgrade, sign-in, legal and shared-viewer pages open after the trial", () => {
    for (const p of ["/", "/login", "/signup", "/pricing", "/pricing?paypal=return&token=X", "/terms", "/privacy", "/admin", "/viewer/abc", "/es/", "/zh-Hant"]) {
      expect(isTrialOpenPath(p.split("?")[0]), p).toBe(true);
    }
  });

  it("locks the app itself", () => {
    for (const p of ["/dashboard", "/ai", "/camera/room-1", "/recordings", "/settings", "/family", "/care-log", "/sleep"]) {
      expect(isTrialOpenPath(p), p).toBe(false);
    }
  });
});

describe("AdSense publisher ID", () => {
  it("accepts real publisher IDs only", () => {
    expect(ADSENSE_CLIENT_RE.test("ca-pub-1234567890123456")).toBe(true);
    expect(ADSENSE_CLIENT_RE.test("ca-app-pub-3940256099942544/6300978111")).toBe(false);
    expect(ADSENSE_CLIENT_RE.test("")).toBe(false);
  });
});
