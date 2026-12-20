export const ADMIN_ROUTE_BASE_PATH = "/asdfghjkl_a_qwertyuiop_d_zxcvbnm_m_qwertyuiop_i_asdfghjkl_n_zxcvbnm";

export function resolveActivePage(pathname) {
  if (!pathname || pathname === "/") return "home";

  const isExploreRoute = pathname === "/explore" || /^\/explore\/\d+$/.test(pathname);

  if (isExploreRoute || pathname === "/search" || pathname.startsWith("/asset/") || ["/photos", "/vectors", "/psd", "/psds", "/videos", "/templates"].includes(pathname)) {
    return "explore";
  }

  if (pathname === "/favorites") return "favorites";
  if (pathname === "/downloads") return "downloads";
  if (pathname === "/upload") return "upload";
  if (pathname === "/profile") return "profile";
  if (pathname === "/payments") return "payments";
  if (pathname === "/contributor") return "contributor";
  if (pathname === "/myuploads") return "myuploads";
  if (pathname === "/customer") return "customer";
  if (pathname === "/dashboard") return "dashboard";
  if (pathname === "/messages") return "messages";

  if (pathname === ADMIN_ROUTE_BASE_PATH || pathname.startsWith(`${ADMIN_ROUTE_BASE_PATH}/`)) {
    if (pathname === `${ADMIN_ROUTE_BASE_PATH}/analytics`) return "analytics";
    if (pathname === `${ADMIN_ROUTE_BASE_PATH}/commerce`) return "commerce";
    if (pathname === `${ADMIN_ROUTE_BASE_PATH}/orders`) return "orders";
    return "admin";
  }

  return "home";
}
