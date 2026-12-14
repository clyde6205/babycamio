import { describe, expect, it } from "vitest";
import { extractViewerKey } from "@/lib/viewer-link";

const id = "109c84b0-3152-49b6-8866-de393095307e";
describe("pasting a camera link", () => {
  it.each([
    [`https://babycam.io/viewer/${id}`],
    [`babycam.io/viewer/${id}`],
    [`https://www.babycam.io/viewer/${id}/`],
    [`Watch my baby camera “Nursery” live on BabyCam.io — tap the link: https://babycam.io/viewer/${id}`],
    [`https://babycam.io/viewer/${id}?utm_source=whatsapp`],
    [`(https://babycam.io/viewer/${id}).`],
    [id],
    [id.toUpperCase()],
  ])("finds the camera in %s", (input) => expect(extractViewerKey(input)).toBe(id));

  it.each([
    [""],
    ["hello"],
    [`https://evil.example/viewer/${id}`],
    [`https://babycam.io.evil.example/viewer/${id}`],
    [`https://notbabycam.io/viewer/${id}`],
    ["ABC123"],
  ])("rejects %s", (input) => expect(extractViewerKey(input)).toBeNull());
});
