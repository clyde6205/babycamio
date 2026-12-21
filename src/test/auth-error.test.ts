import { describe, expect, it } from "vitest";
import { authErrorMessage, isServerUnreachable, SERVER_UNREACHABLE } from "@/lib/authError";

describe("auth error messages", () => {
  it("treats a failed network request as 'server unreachable', not a wrong password", () => {
    expect(isServerUnreachable(new TypeError("Failed to fetch"))).toBe(true);
    expect(isServerUnreachable({ name: "AuthRetryableFetchError", message: "{}", status: 0 })).toBe(true);
    expect(isServerUnreachable(new TypeError("Load failed"))).toBe(true);
    expect(isServerUnreachable(new Error("NetworkError when attempting to fetch resource."))).toBe(true);
    expect(isServerUnreachable({ message: "Service unavailable", status: 503 })).toBe(true);
    expect(authErrorMessage(new TypeError("Failed to fetch"))).toBe(SERVER_UNREACHABLE);
  });

  it("keeps real sign-in errors as they are", () => {
    const wrong = { name: "AuthApiError", message: "Invalid login credentials", status: 400 };
    expect(isServerUnreachable(wrong)).toBe(false);
    expect(authErrorMessage(wrong)).toBe("Invalid login credentials");
    expect(authErrorMessage(new Error("New sign-ups are paused right now."))).toBe("New sign-ups are paused right now.");
  });

  it("never shows an empty or '{}' message", () => {
    expect(authErrorMessage({ message: "" })).toBe("Something went wrong");
    expect(authErrorMessage(undefined)).toBe("Something went wrong");
  });
});
