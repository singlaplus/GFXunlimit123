import { ADMIN_ROUTE_BASE_PATH, resolveActivePage } from "./routeState";

describe("resolveActivePage", () => {
  it("recognizes admin pages only under the obfuscated admin base path", () => {
    expect(resolveActivePage(`${ADMIN_ROUTE_BASE_PATH}/users`)).toBe("admin");
    expect(resolveActivePage("/admin")).toBe("home");
    expect(resolveActivePage("/admin/users")).toBe("home");
  });

  it("maps analytics, commerce, and orders only under the obfuscated admin base path", () => {
    expect(resolveActivePage(`${ADMIN_ROUTE_BASE_PATH}/analytics`)).toBe("analytics");
    expect(resolveActivePage(`${ADMIN_ROUTE_BASE_PATH}/commerce`)).toBe("commerce");
    expect(resolveActivePage(`${ADMIN_ROUTE_BASE_PATH}/orders`)).toBe("orders");
    expect(resolveActivePage("/admin/analytics")).toBe("home");
    expect(resolveActivePage("/admin/commerce")).toBe("home");
  });
});
