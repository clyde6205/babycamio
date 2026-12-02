// Plan-based media quality. Pro = no ads + higher-resolution live video,
// recordings and snapshots. Free is capped at HD 720p.
export type PlanTier = "free" | "pro";

export interface QualityProfile {
  /** Max frame height captured from the camera and sent to viewers. */
  maxHeight: number;
  /** getUserMedia video constraints. */
  capture: MediaTrackConstraints;
  /** Max bitrate for the top live-stream layer (bits/s). */
  liveMaxBitrate: number;
  /** MediaRecorder video bitrate (bits/s). */
  recordingBitsPerSecond: number;
  /** JPEG quality for snapshots (0..1). */
  snapshotQuality: number;
  /** Short label shown in the UI. */
  label: string;
}

export const QUALITY: Record<PlanTier, QualityProfile> = {
  free: {
    maxHeight: 720,
    capture: { width: { ideal: 1280, max: 1280 }, height: { ideal: 720, max: 720 }, frameRate: { ideal: 24, max: 30 } },
    liveMaxBitrate: 1_500_000,
    recordingBitsPerSecond: 1_500_000,
    snapshotQuality: 0.8,
    label: "HD 720p",
  },
  pro: {
    // Ask for 4K; browsers fall back to the best the camera supports (usually 1080p or 4K).
    maxHeight: 2160,
    capture: { width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 30 } },
    liveMaxBitrate: 8_000_000,
    recordingBitsPerSecond: 12_000_000,
    snapshotQuality: 0.95,
    label: "Ultra HD (up to 4K)",
  },
};

export const tierOf = (isPro: boolean): PlanTier => (isPro ? "pro" : "free");

export const videoConstraints = (tier: PlanTier, facingMode?: "user" | "environment"): MediaTrackConstraints => ({
  ...QUALITY[tier].capture,
  ...(facingMode ? { facingMode: { ideal: facingMode } } : {}),
});

/** Scale (w,h) down so height <= maxHeight, keeping aspect ratio. Never upscales. */
export const capSize = (width: number, height: number, maxHeight: number) => {
  if (!width || !height || height <= maxHeight) return { width, height };
  const scale = maxHeight / height;
  return { width: Math.round(width * scale), height: maxHeight };
};

/** Grab the current video frame as a JPEG at the plan's resolution cap. */
export const captureSnapshot = (video: HTMLVideoElement, tier: PlanTier): Promise<Blob> =>
  new Promise((resolve, reject) => {
    const { width, height } = capSize(video.videoWidth, video.videoHeight, QUALITY[tier].maxHeight);
    if (!width || !height) return reject(new Error("No video frame available yet"));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return reject(new Error("Canvas not supported"));
    ctx.drawImage(video, 0, 0, width, height);
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Snapshot failed"))),
      "image/jpeg",
      QUALITY[tier].snapshotQuality,
    );
  });

export const recorderMimeType = () => {
  if (typeof MediaRecorder === "undefined") return "video/webm";
  if (MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")) return "video/webm;codecs=vp9,opus";
  if (MediaRecorder.isTypeSupported("video/webm")) return "video/webm";
  return "video/mp4";
};
