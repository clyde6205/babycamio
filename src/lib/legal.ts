/** Date the Terms, Privacy Policy and Disclaimer last changed. Update it whenever their text changes. */
export const LEGAL_UPDATED = new Date("2026-12-22T00:00:00Z");

export const legalDate = (language: string) =>
  LEGAL_UPDATED.toLocaleDateString(language || "en", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
