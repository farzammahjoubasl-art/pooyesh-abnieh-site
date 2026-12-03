
const COOKIE_NAME = "pooyesh_admin_session";
const SESSION_DURATION = 2 * 60 * 60;
const MAX_TOKEN_LENGTH = 4096;
const MAX_CLOCK_SKEW = 30;
const SESSION_KEY_PREFIX = "admin-session:";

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
    return new URL(origin).origin ===
      new URL(request.url).origin;
  } catch {
    return false;
  }
}

// تبدیل بایت‌ها به Base64 URL-safe
function base64urlEncodeBytes(bytes) {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

// تبدیل متن به Base64 URL-safe
function base64urlEncodeText(value) {
  return base64urlEncodeBytes(
    new TextEncoder().encode(value)
  );
}

// تبدیل Base64 URL-safe به متن
function base64urlDecodeText(value) {
  if (
    typeof value !== "string" ||
    !/^[A-Za-z0-9_-]+$/.test(value) ||
    value.length % 4 === 1
  ) {
    throw new Error("Invalid Base64 value");
  }

  const base64 = value
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  const padded = base64.padEnd(
    Math.ceil(base64.length / 4) * 4,
    "="
  );

  const binary = atob(padded);

  const bytes = Uint8Array.from(
    binary,
    character => character.charCodeAt(0)
  );

  return new TextDecoder("utf-8", {
    fatal: true
  }).decode(bytes);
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

  return base64urlEncodeBytes(
    new Uint8Array(signature)
  );
}

// ساخت کلید نشست در KV
function sessionKey(sessionId) {
  return SESSION_KEY_PREFIX + sessionId;
}

// اعتبارسنجی تنظیمات نشست
function validSessionEnvironment(env) {
  return (
    typeof env?.SESSION_SECRET === "string" &&
    env.SESSION_SECRET.length >= 32 &&
    env.POOYESH_KV &&
    typeof env.POOYESH_KV.put === "function" &&
    typeof env.POOYESH_KV.get === "function" &&
    typeof env.POOYESH_KV.delete === "function"
  );
}

// اعتبارسنجی ساختار اطلاعات نشست
function validSessionPayload(payload) {
  const now = Math.floor(Date.now() / 1000);

  return (
    payload &&
    typeof payload.sub === "string" &&
    payload.sub.length >= 1 &&
    payload.sub.length <= 128 &&
    typeof payload.sid === "string" &&
    /^[0-9a-f-]{36}$/i.test(payload.sid) &&
    Number.isSafeInteger(payload.iat) &&
    Number.isSafeInteger(payload.exp) &&
    payload.iat > 0 &&
    payload.iat <= now + MAX_CLOCK_SKEW &&
    payload.exp > payload.iat &&
    payload.exp > now &&
    payload.exp - payload.iat <= SESSION_DURATION
  );
}

// بررسی امضا و محتوای توکن
async function verifySessionToken(token, env) {
  if (
    typeof token !== "string" ||
    token.length > MAX_TOKEN_LENGTH
  ) {
    return null;
  }

  const parts = token.split(".");

  if (
    parts.length !== 2 ||
    !parts[0] ||
    !parts[1] ||
    parts[1].length !== 43
  ) {
    return null;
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
      return null;
    }

    const payload = JSON.parse(
      base64urlDecodeText(parts[0])
    );

    if (!validSessionPayload(payload)) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

// ساخت نشست مدیر و ثبت آن در KV
export async function makeSession(username, env) {
  if (!validSessionEnvironment(env)) {
    throw new Error("Invalid session environment");
  }

  if (
    typeof username !== "string" ||
    username.length < 1 ||
    username.length > 128
  ) {
    throw new Error("Invalid username");
  }

  const issuedAt = Math.floor(Date.now() / 1000);
  const sessionId = crypto.randomUUID();

  const payloadObject = {
    sub: username,
    sid: sessionId,
    iat: issuedAt,
    exp: issuedAt + SESSION_DURATION
  };

  const payload = base64urlEncodeText(
    JSON.stringify(payloadObject)
  );

  const signature = await sign(
    payload,
    env.SESSION_SECRET
  );

  const token = `${payload}.${signature}`;

  // ثبت نشست در فضای ذخیره‌سازی
  await env.POOYESH_KV.put(
    sessionKey(sessionId),
    JSON.stringify({
      sub: username,
      sid: sessionId,
      exp: payloadObject.exp,
      revoked: false
    }),
    {
      expirationTtl: SESSION_DURATION
    }
  );

  return token;
}

// تنظیم کوکی امن
export function sessionCookie(token) {
  if (
    typeof token !== "string" ||
    token.length > MAX_TOKEN_LENGTH ||
    !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)
  ) {
    throw new Error("Invalid session token");
  }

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
    .map(value => value.trim())
    .find(value => value.startsWith(name + "="));

  if (!item) return null;

  try {
    return decodeURIComponent(
      item.slice(name.length + 1)
    );
  } catch {
    return null;
  }
}

// بررسی اعتبار نشست مدیر با کنترل KV
export async function isAdmin(request, env) {
  if (!validSessionEnvironment(env)) {
    return false;
  }

  const token = getCookie(
    request,
    COOKIE_NAME
  );

  if (!token) return false;

  const payload = await verifySessionToken(
    token,
    env
  );

  if (!payload) return false;

  try {
    const stored = await env.POOYESH_KV.get(
      sessionKey(payload.sid),
      "json"
    );

    if (
      !stored ||
      stored.revoked !== false ||
      stored.sid !== payload.sid ||
      stored.sub !== payload.sub ||
      stored.exp !== payload.exp
    ) {
      return false;
    }

    return true;
  } catch {
    // در صورت خرابی KV دسترسی مدیر رد می‌شود
    return false;
  }
}

// ابطال نشست مدیر در KV
export async function revokeSession(request, env) {
  if (!validSessionEnvironment(env)) {
    throw new Error("Invalid session environment");
  }

  const token = getCookie(
    request,
    COOKIE_NAME
  );

  if (!token) {
    return true;
  }

  const payload = await verifySessionToken(
    token,
    env
  );

  // توکن نامعتبر اجازه دسترسی ندارد
  if (!payload) {
    return true;
  }

  const key = sessionKey(payload.sid);

  const stored = await env.POOYESH_KV.get(
    key,
    "json"
  );

  if (!stored) {
    return true;
  }

  if (
    stored.sid !== payload.sid ||
    stored.sub !== payload.sub
  ) {
    throw new Error("Session record mismatch");
  }

  await env.POOYESH_KV.delete(key);

  return true;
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
    .map(byte =>
      byte.toString(16).padStart(2, "0")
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
  const length = Math.max(a.length, b.length);

  for (let i = 0; i < length; i++) {
    diff |=
      (a.charCodeAt(i) || 0) ^
      (b.charCodeAt(i) || 0);
  }

  return diff === 0;
}
