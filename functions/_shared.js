
const COOKIE_NAME = "pooyesh_admin_session";
const SESSION_DURATION = 2 * 60 * 60;

// پاسخ JSON
export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store, private",
      "x-content-type-options": "nosniff",
      ...headers
    }
  });
}

// بررسی مبدأ درخواست
export function validOrigin(request) {
  const origin = request.headers.get("Origin");
  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

// تبدیل به Base64 URL-safe
function base64urlEncode(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

// تبدیل از Base64 URL-safe
function base64urlDecode(value) {
  const base64 = value
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  const binary = atob(base64);
  const bytes = Uint8Array.from(
    binary,
    c => c.charCodeAt(0)
  );

  return new TextDecoder().decode(bytes);
}

// امضای HMAC-SHA256
async function sign(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    {
      name: "HMAC",
      hash: "SHA-256"
    },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(value)
  );

  const bytes = new Uint8Array(signature);
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return base64urlEncode(binary);
}

// ساخت نشست مدیر
export async function makeSession(username, env) {
  if (
    !env.SESSION_SECRET ||
    env.SESSION_SECRET.length < 32
  ) {
    throw new Error("Invalid session secret");
  }

  const payload = base64urlEncode(
    JSON.stringify({
      sub: username,
      iat: Math.floor(Date.now() / 1000),
      exp:
        Math.floor(Date.now() / 1000) +
        SESSION_DURATION
    })
  );

  const signature = await sign(
    payload,
    env.SESSION_SECRET
  );

  return `${payload}.${signature}`;
}

// تنظیم کوکی امن
export function sessionCookie(token) {
  return (
    `${COOKIE_NAME}=${token}; ` +
    "HttpOnly; Secure; SameSite=Strict; " +
    `Path=/; Max-Age=${SESSION_DURATION}`
  );
}

// پاک‌کردن کوکی نشست
export const clearSessionCookie =
  `${COOKIE_NAME}=; HttpOnly; Secure; ` +
  "SameSite=Strict; Path=/; Max-Age=0";

// خواندن کوکی
export function getCookie(request, name) {
  const cookies =
    request.headers.get("Cookie") || "";

  const item = cookies
    .split(";")
    .map(v => v.trim())
    .find(v => v.startsWith(name + "="));

  if (!item) return null;

  try {
    return decodeURIComponent(
      item.slice(name.length + 1)
    );
  } catch {
    return null;
  }
}

// بررسی اعتبار نشست مدیر
export async function isAdmin(request, env) {
  if (
    !env.SESSION_SECRET ||
    env.SESSION_SECRET.length < 32
  ) {
    return false;
  }

  const token = getCookie(
    request,
    COOKIE_NAME
  );

  if (!token || token.length > 4096) {
    return false;
  }

  const parts = token.split(".");

  if (parts.length !== 2) {
    return false;
  }

  try {
    const expected = await sign(
      parts[0],
      env.SESSION_SECRET
    );

    if (
      !constantTimeTextEqual(
        parts[1],
        expected
      )
    ) {
      return false;
    }

    const payload = JSON.parse(
      base64urlDecode(parts[0])
    );

    const now = Math.floor(
      Date.now() / 1000
    );

    return (
      typeof payload.sub === "string" &&
      payload.sub.length > 0 &&
      Number.isFinite(payload.iat) &&
      Number.isFinite(payload.exp) &&
      payload.iat <= now &&
      payload.exp > now &&
      payload.exp - payload.iat <=
        SESSION_DURATION
    );

  } catch {
    return false;
  }
}

// SHA-256
export async function sha256Hex(value) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value)
  );

  return Array.from(
    new Uint8Array(digest)
  )
    .map(b =>
      b.toString(16).padStart(2, "0")
    )
    .join("");
}

// مقایسه زمان‌ثابت رشته‌ها
export function constantTimeTextEqual(a, b) {
  if (
    typeof a !== "string" ||
    typeof b !== "string"
  ) {
    return false;
  }

  let diff = a.length ^ b.length;
  const length = Math.max(
    a.length,
    b.length
  );

  for (let i = 0; i < length; i++) {
    diff |=
      (a.charCodeAt(i) || 0) ^
      (b.charCodeAt(i) || 0);
  }

  return diff === 0;
}
