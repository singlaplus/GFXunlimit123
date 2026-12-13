import { getOrCreateVisitorId } from "./visitorId";

describe("getOrCreateVisitorId", () => {
  const cookieName = "gfx_visitor_id";

  beforeEach(() => {
    document.cookie = `${cookieName}=; Max-Age=0; Path=/`;
  });

  it("reuses a valid first-party visitor ID cookie", () => {
    const visitorId = "9a7b3c2d-1e4f-4a6b-8c0d-123456789abc";
    document.cookie = `${cookieName}=${visitorId}; Path=/`;

    expect(getOrCreateVisitorId()).toBe(visitorId);
  });

  it("creates and persists a random visitor ID when the cookie is missing", () => {
    const originalCrypto = Object.getOwnPropertyDescriptor(window, "crypto");
    const visitorId = "123e4567-e89b-42d3-a456-426614174000";
    Object.defineProperty(window, "crypto", {
      configurable: true,
      value: { randomUUID: jest.fn(() => visitorId) }
    });

    try {
      expect(getOrCreateVisitorId()).toBe(visitorId);
      expect(document.cookie).toContain(`${cookieName}=${visitorId}`);
    } finally {
      if (originalCrypto) {
        Object.defineProperty(window, "crypto", originalCrypto);
      } else {
        delete window.crypto;
      }
    }
  });
});
