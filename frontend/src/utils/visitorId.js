const VISITOR_ID_COOKIE = "gfx_visitor_id";
const VISITOR_ID_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const readVisitorIdCookie = () => {
  const cookie = document.cookie
    .split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith(`${VISITOR_ID_COOKIE}=`));
  const visitorId = cookie?.slice(VISITOR_ID_COOKIE.length + 1);
  return UUID_PATTERN.test(visitorId || "") ? visitorId : null;
};

const createVisitorId = () => {
  const cryptoApi = window.crypto;
  if (typeof cryptoApi?.randomUUID === "function") return cryptoApi.randomUUID();
  if (typeof cryptoApi?.getRandomValues !== "function") return null;

  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

export const getOrCreateVisitorId = () => {
  const existingVisitorId = readVisitorIdCookie();
  if (existingVisitorId) return existingVisitorId;

  const visitorId = createVisitorId();
  if (!visitorId || !UUID_PATTERN.test(visitorId)) return null;

  const secureAttribute = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${VISITOR_ID_COOKIE}=${visitorId}; Max-Age=${VISITOR_ID_MAX_AGE_SECONDS}; Path=/; SameSite=Lax${secureAttribute}`;
  return readVisitorIdCookie();
};
