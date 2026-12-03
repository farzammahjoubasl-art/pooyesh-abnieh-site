
const COOKIE_NAME = "pooyesh_admin_session";
const SESSION_DURATION = 2 * 60 * 60;
const REVOKED_SESSION_PREFIX = "revoked-session:";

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

  return base64urlEncodeBytes(
    new Uint8Array(signature)
  );
}

// بررسی ساختار و امضای نشست
async function verifySessionToken(token, env) {
  if (
    typeof env.SESSION_SECRET !== "string" ||
    env.SESSION_SECRET.length < 32
  ) {
    return null;
  }

  if (
    typeof token !== "string" ||
    !token ||
    token.length > 4096
  ) {
    return null;
  }

  const parts = token.split(".");

  if (
    parts.length !== 2 ||
    !parts[0] ||
    !parts[1]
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

    const now = Math.floor(Date.now() / 1000);

    if (
      typeof payload.sub !== "string" ||
      payload.sub.length === 0 ||
      !Number.isFinite(payload.iat) ||
      !Number.isFinite(payload.exp) ||
      payload.iat <= 0 ||
      payload.iat > now ||
      payload.exp <= payload.iat ||
      payload.exp - payload.iat > SESSION_DURATION
    ) {
      return null;
    }

    return payload;

  } catch {
    return null;
  }
}

// ساخت نشست مدیر
export async function makeSession(username, env) {
  if (
    typeof env.SESSION_SECRET !== "string" ||
    env.SESSION_SECRET.length < 32
  ) {
    throw new Error("Invalid session secret");
  }

  if (
    typeof username !== "string" ||
    !username.trim()
  ) {
    throw new Error("Invalid username");
  }

  const issuedAt = Math.floor(Date.now() / 1000);

  const payload = base64urlEncodeText(
    JSON.stringify({
      sub: username,
      iat: issuedAt,
      exp: issuedAt + SESSION_DURATION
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

// تولید کلید ابطال نشست
async function getRevokedSessionKey(token) {
  const tokenHash = await sha256Hex(token);

  return REVOKED_SESSION_PREFIX + tokenHash;
}

// بررسی اینکه نشست قبلاً باطل شده است
async function isSessionRevoked(token, env) {
  if (
    !env.POOYESH_KV ||
    typeof env.POOYESH_KV.get !== "function"
  ) {
    throw new Error("Session storage unavailable");
  }

  const key = await getRevokedSessionKey(token);

  const revoked = await env.POOYESH_KV.get(key);

  return revoked !== null;
}

// ابطال نشست فعلی مدیر
export async function revokeSession(request, env) {
  const token = getCookie(
    request,
    COOKIE_NAME
  );

  // اگر کوکی وجود ندارد، نشست فعالی برای ابطال نیست.
  if (!token) {
    return true;
  }

  const payload = await verifySessionToken(
    token,
    env
  );

  // توکن نامعتبر یا منقضی دیگر اعتبار ندارد.
  if (!payload) {
    return true;
  }

  const now = Math.floor(Date.now() / 1000);
  const remaining = payload.exp - now;

  if (remaining <= 0) {
    return true;
  }

  if (
    !env.POOYESH_KV ||
    typeof env.POOYESH_KV.put !== "function"
  ) {
    throw new Error("Session storage unavailable");
  }

  const key = await getRevokedSessionKey(token);

  // حداقل TTL مجاز KV برابر ۶۰ ثانیه است.
  const expirationTtl = Math.max(
    60,
    Math.ceil(remaining)
  );

  await env.POOYESH_KV.put(
    key,
    "1",
    {
      expirationTtl
    }
  );

  return true;
}

// بررسی اعتبار نشست مدیر
export async function isAdmin(request, env) {
  const token = getCookie(
    request,
    COOKIE_NAME
  );

  if (!token) {
    return false;
  }

  try {
    const payload = await verifySessionToken(
      token,
      env
    );

    if (!payload) {
      return false;
    }

    // در صورت نبود KV یا خطای خواندن، دسترسی رد می‌شود.
    const revoked = await isSessionRevoked(
      token,
      env
    );

    return revoked === false;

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
