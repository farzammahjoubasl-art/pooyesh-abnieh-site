
import {
  json,
  validOrigin,
  makeSession,
  sessionCookie,
  sha256Hex,
  constantTimeTextEqual
} from "../../_shared.js";

const TURNSTILE_VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

const EXPECTED_HOSTNAME = "admin.pouyeshabnieh.ir";
const EXPECTED_ACTION = "admin_login";

const MAX_BODY_SIZE = 4096;
const MAX_ATTEMPTS = 8;
const WINDOW_MS = 15 * 60 * 1000;
const WINDOW_TTL = 960;
const VERIFY_TIMEOUT = 8000;

// خواندن بدنه درخواست با محدودیت حجم
async function readLimitedBody(request, maxBytes) {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength !== null) {
    const length = Number(contentLength);

    if (
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > maxBytes
    ) {
      return null;
    }
  }

  if (!request.body) return null;

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      total += value.byteLength;

      if (total > maxBytes) {
        await reader.cancel();
        return null;
      }

      chunks.push(value);
    }
  } catch {
    return null;
  } finally {
    try {
      reader.releaseLock();
    } catch {}
  }

  const bytes = new Uint8Array(total);
  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return new TextDecoder("utf-8", {
      fatal: true
    }).decode(bytes);
  } catch {
    return null;
  }
}

// خواندن شمارنده تلاش‌ها
async function readAttempts(kv, key) {
  let data;

  try {
    data = await kv.get(key, "json");
  } catch {
    throw new Error("KV_READ_FAILED");
  }

  if (data === null) {
    return {
      start: Date.now(),
      count: 0
    };
  }

  if (
    !data ||
    !Number.isSafeInteger(data.start) ||
    !Number.isSafeInteger(data.count) ||
    data.start <= 0 ||
    data.count < 0 ||
    data.count > MAX_ATTEMPTS
  ) {
    throw new Error("INVALID_ATTEMPT_DATA");
  }

  const now = Date.now();

  if (
    now < data.start ||
    now - data.start >= WINDOW_MS
  ) {
    return {
      start: now,
      count: 0
    };
  }

  return data;
}

// ثبت تلاش ناموفق
async function saveFailedAttempt(kv, key, attempts) {
  const updated = {
    start: attempts.start,
    count: Math.min(
      attempts.count + 1,
      MAX_ATTEMPTS
    )
  };

  try {
    await kv.put(
      key,
      JSON.stringify(updated),
      {
        expirationTtl: WINDOW_TTL
      }
    );
  } catch {
    throw new Error("KV_WRITE_FAILED");
  }

  return updated;
}

// بررسی پاسخ Turnstile
function validTurnstileResponse(result) {
  if (
    !result ||
    typeof result !== "object" ||
    result.success !== true ||
    result.hostname !== EXPECTED_HOSTNAME ||
    result.action !== EXPECTED_ACTION
  ) {
    return false;
  }

  const challengeTime = Date.parse(
    result.challenge_ts
  );

  if (!Number.isFinite(challengeTime)) {
    return false;
  }

  const now = Date.now();

  return (
    challengeTime <= now + 30000 &&
    now - challengeTime <= 5 * 60 * 1000
  );
}

// پاسخ خطای عمومی
function errorResponse(message, status) {
  return json(
    { error: message },
    status
  );
}

export async function onRequestPost({ request, env }) {
  // بررسی مبدأ
  if (!validOrigin(request)) {
    return errorResponse(
      "درخواست نامعتبر است.",
      403
    );
  }

  // بررسی نوع محتوا
  const contentType = (
    request.headers.get("Content-Type") || ""
  )
    .split(";")[0]
    .trim()
    .toLowerCase();

  if (contentType !== "application/json") {
    return errorResponse(
      "نوع درخواست معتبر نیست.",
      415
    );
  }

  // بررسی فضای ذخیره‌سازی
  if (
    !env.POOYESH_KV ||
    typeof env.POOYESH_KV.get !== "function" ||
    typeof env.POOYESH_KV.put !== "function" ||
    typeof env.POOYESH_KV.delete !== "function"
  ) {
    return errorResponse(
      "فضای ذخیره‌سازی امنیتی تنظیم نشده است.",
      503
    );
  }

  const {
    ADMIN_USERNAME,
    ADMIN_PASSWORD,
    SESSION_SECRET,
    TURNSTILE_SECRET_KEY
  } = env;

  // بررسی تنظیمات محرمانه
  if (
    typeof ADMIN_USERNAME !== "string" ||
    ADMIN_USERNAME.length < 1 ||
    ADMIN_USERNAME.length > 128 ||
    typeof ADMIN_PASSWORD !== "string" ||
    ADMIN_PASSWORD.length < 14 ||
    ADMIN_PASSWORD.length > 200 ||
    typeof SESSION_SECRET !== "string" ||
    SESSION_SECRET.length < 32 ||
    typeof TURNSTILE_SECRET_KEY !== "string" ||
    !TURNSTILE_SECRET_KEY
  ) {
    return errorResponse(
      "تنظیمات امنیتی مدیر در Cloudflare کامل نیست.",
      503
    );
  }

  // دریافت بدنه محدودشده
  const raw = await readLimitedBody(
    request,
    MAX_BODY_SIZE
  );

  if (raw === null) {
    return errorResponse(
      "درخواست نامعتبر یا بیش از حد بزرگ است.",
      413
    );
  }

  // تجزیه JSON
  let body;

  try {
    body = JSON.parse(raw);
  } catch {
    return errorResponse(
      "اطلاعات ورود نامعتبر است.",
      400
    );
  }

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    return errorResponse(
      "ساختار اطلاعات ورود نامعتبر است.",
      400
    );
  }

  // بررسی ورودی‌ها
  if (
    typeof body.username !== "string" ||
    typeof body.password !== "string" ||
    typeof body.turnstileToken !== "string"
  ) {
    return errorResponse(
      "اطلاعات ورود نامعتبر است.",
      400
    );
  }

  const username = body.username;
  const password = body.password;
  const turnstileToken = body.turnstileToken;

  if (
    username.length < 1 ||
    username.length > 128 ||
    password.length < 1 ||
    password.length > 200 ||
    turnstileToken.length < 1 ||
    turnstileToken.length > 2048
  ) {
    return errorResponse(
      "نام کاربری، رمز عبور و تأیید امنیتی الزامی هستند.",
      400
    );
  }

  // دریافت IP معتبر از Cloudflare
  const ip = request.headers.get(
    "CF-Connecting-IP"
  );

  if (
    !ip ||
    ip.length > 64 ||
    ip.includes(",")
  ) {
    return errorResponse(
      "شناسایی درخواست امکان‌پذیر نیست.",
      503
    );
  }

  // ساخت کلید محدودیت تلاش با کلید محرمانه
  let key;

  try {
    key = "login-attempts:" +
      await sha256Hex(
        SESSION_SECRET + ":" + ip
      );
  } catch {
    return errorResponse(
      "بررسی امنیتی موقتاً در دسترس نیست.",
      503
    );
  }

  // خواندن شمارنده تلاش‌ها
  let attempts;

  try {
    attempts = await readAttempts(
      env.POOYESH_KV,
      key
    );
  } catch {
    return errorResponse(
      "بررسی امنیتی موقتاً در دسترس نیست.",
      503
    );
  }

  // محدودیت تلاش ورود
  if (attempts.count >= MAX_ATTEMPTS) {
    return json(
      {
        error: "تعداد تلاش‌ها زیاد است. ۱۵ دقیقه دیگر دوباره امتحان کنید."
      },
      429,
      {
        "Retry-After": "900"
      }
    );
  }

  // اعتبارسنجی سمت سرور Turnstile
  let verification;

  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    VERIFY_TIMEOUT
  );

  try {
    const formData = new URLSearchParams();

    formData.set(
      "secret",
      TURNSTILE_SECRET_KEY
    );

    formData.set(
      "response",
      turnstileToken
    );

    formData.set(
      "remoteip",
      ip
    );

    const verifyResponse = await fetch(
      TURNSTILE_VERIFY_URL,
      {
        method: "POST",
        headers: {
          "Content-Type":
            "application/x-www-form-urlencoded"
        },
        body: formData.toString(),
        signal: controller.signal
      }
    );

    if (!verifyResponse.ok) {
      return errorResponse(
        "سرویس امنیتی Cloudflare موقتاً در دسترس نیست.",
        503
      );
    }

    verification = await verifyResponse.json();

  } catch {
    return errorResponse(
      "بررسی امنیتی موقتاً در دسترس نیست. دوباره تلاش کنید.",
      503
    );

  } finally {
    clearTimeout(timeout);
  }

  // بررسی نتیجه کپچا
  if (!validTurnstileResponse(verification)) {
    try {
      await saveFailedAttempt(
        env.POOYESH_KV,
        key,
        attempts
      );
    } catch {
      return errorResponse(
        "ثبت وضعیت امنیتی ناموفق بود.",
        503
      );
    }

    return errorResponse(
      "تأیید امنیتی معتبر نیست. لطفاً دوباره کپچا را انجام دهید.",
      403
    );
  }

  // بررسی نام کاربری و رمز عبور
  const okUser = constantTimeTextEqual(
    username,
    ADMIN_USERNAME
  );

  const okPass = constantTimeTextEqual(
    password,
    ADMIN_PASSWORD
  );

  if (!okUser || !okPass) {
    try {
      await saveFailedAttempt(
        env.POOYESH_KV,
        key,
        attempts
      );
    } catch {
      return errorResponse(
        "ثبت وضعیت امنیتی ناموفق بود.",
        503
      );
    }

    return errorResponse(
      "نام کاربری یا رمز عبور اشتباه است.",
      401
    );
  }

  // ساخت نشست امن
  let token;

  try {
    token = await makeSession(
      username,
      env
    );
  } catch {
    return errorResponse(
      "ساخت نشست امن امکان‌پذیر نیست.",
      503
    );
  }

  // پاک‌کردن شمارنده پس از ورود موفق
  try {
    await env.POOYESH_KV.delete(key);
  } catch {
    return errorResponse(
      "ورود موقتاً امکان‌پذیر نیست. دوباره تلاش کنید.",
      503
    );
  }

  // ارسال کوکی امن
  try {
    return json(
      { ok: true },
      200,
      {
        "set-cookie": sessionCookie(token)
      }
    );
  } catch {
    return errorResponse(
      "ایجاد نشست امن امکان‌پذیر نیست.",
      503
    );
  }
}
