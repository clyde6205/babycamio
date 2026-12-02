import { describe, expect, it } from "vitest";
import { PUBLIC_BASE, viewerLink, whatsappUrl, smsUrl } from "@/lib/share";

describe("private viewer links", () => {
  it("uses the canonical BabyCam domain", () => {
    expect(PUBLIC_BASE).toBe("https://babycam.io");
  });

  it("encodes an opaque invitation token in the viewer route", () => {
    const token = "e8f42c3a-1d5a-4c9b-a1e7-0f8c0c0a9b10";
    expect(viewerLink(token)).toBe(`https://babycam.io/viewer/${encodeURIComponent(token)}`);
  });

  it("does not turn room identifiers into a different route", () => {
    const token = "invite-token-with+reserved/chars";
    expect(viewerLink(token)).toContain(encodeURIComponent(token));
  });
});

describe("phone share fallbacks", () => {
  it("normalizes international WhatsApp phone numbers", () => {
    expect(whatsappUrl("Watch my camera", "+1 (415) 555-0132"))
      .toBe("https://wa.me/14155550132?text=Watch%20my%20camera");
  });

  it("preserves the plus sign for SMS phone numbers", () => {
    expect(smsUrl("BabyCam invite", "+63 917 123 4567"))
      .toBe("sms:+639171234567?body=BabyCam%20invite");
  });
});

describe("share grants", () => {
  it("labels the anyone-with-the-link grant for owners", async () => {
    const { grantLabel, LINK_ACCESS_EMAIL } = await import("@/lib/share");
    expect(grantLabel(LINK_ACCESS_EMAIL)).toMatch(/link/i);
    expect(grantLabel("grandma@example.com")).toBe("grandma@example.com");
  });
});

describe("regional share channels", () => {
  it("puts the region's favourite messenger first", async () => {
    const { channelOrder } = await import("@/lib/share");
    expect(channelOrder("tl")[0]).toBe("messenger");
    expect(channelOrder("ja")[0]).toBe("line");
    expect(channelOrder("ru")[0]).toBe("telegram");
    expect(channelOrder("pt-BR")[0]).toBe("whatsapp");
  });

  it("never drops a channel", async () => {
    const { channelOrder } = await import("@/lib/share");
    for (const lang of ["en", "tl", "ja", "ru", "bg", "fa", "en-US", "zh-Hant"]) {
      expect(new Set(channelOrder(lang)).size).toBe(10);
    }
  });

  it("builds LINE, Viber and X share links with the message encoded", async () => {
    const { lineUrl, viberUrl, xUrl } = await import("@/lib/share");
    expect(lineUrl("Hi & watch")).toBe("https://line.me/R/share?text=Hi%20%26%20watch");
    expect(viberUrl("a b")).toBe("viber://forward?text=a%20b");
    expect(xUrl("https://babycam.io/viewer/x", "Watch")).toContain("url=https%3A%2F%2Fbabycam.io%2Fviewer%2Fx");
  });
});
