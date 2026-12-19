import {
  INACTIVITY_TIMEOUT_MS,
  getRemainingInactivityMs,
} from "./inactivitySession";

describe("inactivity session countdown", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("continues counting elapsed time while the page is hidden", () => {
    const now = 1_000_000;
    const lastActivityAt = now - 5000;
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });

    expect(getRemainingInactivityMs(lastActivityAt, now)).toBe(INACTIVITY_TIMEOUT_MS - 5000);
  });

  it("returns no time when the persisted activity timestamp has expired", () => {
    const now = 1_000_000;
    const lastActivityAt = now - INACTIVITY_TIMEOUT_MS;

    expect(getRemainingInactivityMs(lastActivityAt, now)).toBe(0);
  });
});
