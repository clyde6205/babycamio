import { describe, expect, it } from "vitest";
import { QUALITY, capSize, tierOf, videoConstraints } from "@/lib/plan-quality";

describe("plan quality", () => {
  it("Free is capped at 720p, Pro allows up to 4K", () => {
    expect(QUALITY.free.maxHeight).toBe(720);
    expect(QUALITY.pro.maxHeight).toBe(2160);
    expect(QUALITY.pro.recordingBitsPerSecond).toBeGreaterThan(QUALITY.free.recordingBitsPerSecond);
    expect(QUALITY.pro.snapshotQuality).toBeGreaterThan(QUALITY.free.snapshotQuality);
  });
  it("maps subscription state to a tier", () => {
    expect(tierOf(true)).toBe("pro");
    expect(tierOf(false)).toBe("free");
  });
  it("never upscales and keeps aspect ratio", () => {
    expect(capSize(1920, 1080, 720)).toEqual({ width: 1280, height: 720 });
    expect(capSize(640, 480, 720)).toEqual({ width: 640, height: 480 });
    expect(capSize(3840, 2160, 2160)).toEqual({ width: 3840, height: 2160 });
  });
  it("asks the camera for the plan's resolution", () => {
    expect(videoConstraints("free").height).toEqual({ ideal: 720, max: 720 });
    expect(videoConstraints("pro", "environment").facingMode).toEqual({ ideal: "environment" });
  });
});
