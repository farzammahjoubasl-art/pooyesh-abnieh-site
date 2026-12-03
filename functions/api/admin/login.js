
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

// خواندن بدنه درخواست با محدودیت واقعی حجم
async function readLimitedBody(request, maxBytes) {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength !== null) {
    const length = Number(contentLength);

    if (!Number.isSafeInteger(length) || length < 0 || length > maxBytes) {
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

// خواندن شمارنده تلاش‌ها از KV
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
    !Number.isFinite(data.start) ||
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
    count: attempts.count + 1
  };

  try {
    await kv.put(
      key,
      JSON.stringify(updated),
      { expirationTtl: WINDOW_TTL }
    );
  } catch {
    throw new Error("KV_WRITE_FAILED");
  }

  return updated;
}

export async function onRequestPost({ request, env }) {
  // بررسی مبدأ درخواست
  if (!validOrigin(request)) {
    return json({
      error: "درخواست نامعتبر است."
    }, 403);
  }

  // بررسی نوع درخواست
  const contentType = request.headers.get("Content-Type") || "";

  if (!contentType.toLowerCase().includes("application/json")) {
    return json({
      error: "نوع درخواست معتبر نیست."
    }, 415);
  }

  // بررسی KV
  if (!env.POOYESH_KV) {
    return json({
      error: "فضای ذخیره‌سازی امنیتی تنظیم نشده است."
    }, 503);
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
    !ADMIN_USERNAME ||
    typeof ADMIN_PASSWORD !== "string" ||
    ADMIN_PASSWORD.length < 14 ||
    typeof SESSION_SECRET !== "string" ||
    SESSION_SECRET.length < 32 ||
    typeof TURNSTILE_SECRET_KEY !== "string" ||
    !TURNSTILE_SECRET_KEY
  ) {
    return json({
      error: "تنظیمات امنیتی مدیر در Cloudflare کامل نیست."
    }, 503);
  }

  // خواندن محدودشده بدنه درخواست
  const raw = await readLimitedBody(
    request,
    MAX_BODY_SIZE
  );

  if (raw === null) {
    return json({
      error: "درخواست نامعتبر یا بیش از حد بزرگ است."
    }, 413);
  }

  // تجزیه JSON
  let body;

  try {
    body = JSON.parse(raw);
  } catch {
    return json({
      error: "اطلاعات ورود نامعتبر است."
    }, 400);
  }

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    return json({
      error: "ساختار اطلاعات ورود نامعتبر است."
    }, 400);
  }

  // بررسی فیلدهای ورودی
  if (
    typeof body.username !== "string" ||
    typeof body.password !== "string" ||
    typeof body.turnstileToken !== "string"
  ) {
    return json({
      error: "اطلاعات ورود نامعتبر است."
    }, 400);
  }

  const username = body.username;
  const password = body.password;
  const turnstileToken = body.turnstileToken;

  if (
    !username ||
    username.length > 100 ||
    !password ||
    password.length > 200 ||
    !turnstileToken ||
    turnstileToken.length > 2048
  ) {
    return json({
      error: "نام کاربری، رمز عبور و تأیید امنیتی الزامی هستند."
    }, 400);
  }

  // شناسایی IP
  const ip =
    request.headers.get("CF-Connecting-IP") || "unknown";

  const key =
    "login-attempts:" + await sha256Hex(ip);

  // خواندن شمارنده؛ در صورت خرابی KV ورود متوقف می‌شود
  let attempts;

  try {
    attempts = await readAttempts(
      env.POOYESH_KV,
      key
    );
  } catch {
    return json({
      error: "بررسی امنیتی موقتاً در دسترس نیست."
    }, 503);
  }

  // محدودیت تلاش ورود
  if (attempts.count >= MAX_ATTEMPTS) {
    return json({
      error: "تعداد تلاش‌ها زیاد است. ۱۵ دقیقه دیگر دوباره امتحان کنید."
    }, 429, {
      "Retry-After": "900"
    });
  }

  // اعتبارسنجی سمت سرور Cloudflare Turnstile
  let verification;

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    8000
  );

  try {
    const formData = new URLSearchParams();

    formData.set("secret", TURNSTILE_SECRET_KEY);
    formData.set("response", turnstileToken);

    if (ip !== "unknown") {
      formData.set("remoteip", ip);
    }

    const verifyResponse = await fetch(
      TURNSTILE_VERIFY_URL,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: formData.toString(),
        signal: controller.signal
      }
    );

    if (!verifyResponse.ok) {
      return json({
        error: "سرویس امنیتی Cloudflare موقتاً در دسترس نیست."
      }, 503);
    }

    verification = await verifyResponse.json();

  } catch {
    return json({
      error: "بررسی امنیتی موقتاً در دسترس نیست. دوباره تلاش کنید."
    }, 503);

  } finally {
    clearTimeout(timeout);
  }

  // بررسی نتیجه کپچا
  const captchaValid =
    verification &&
    verification.success === true &&
    verification.hostname === EXPECTED_HOSTNAME &&
    verification.action === EXPECTED_ACTION;

  if (!captchaValid) {
    try {
      await saveFailedAttempt(
        env.POOYESH_KV,
        key,
        attempts
      );
    } catch {
      return json({
        error: "ثبت وضعیت امنیتی ناموفق بود. دوباره تلاش کنید."
      }, 503);
    }

    return json({
      error: "تأیید امنیتی معتبر نیست. لطفاً دوباره کپچا را انجام دهید."
    }, 403);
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
      return json({
        error: "ثبت وضعیت امنیتی ناموفق بود. دوباره تلاش کنید."
      }, 503);
    }

    return json({
      error: "نام کاربری یا رمز عبور اشتباه است."
    }, 401);
  }

  // ساخت نشست مدیر
  let token;

  try {
    token = await makeSession(username, env);
  } catch {
    return json({
      error: "ساخت نشست امن امکان‌پذیر نیست."
    }, 503);
  }

  // پاک‌کردن شمارنده پس از ورود موفق
  try {
    await env.POOYESH_KV.delete(key);
  } catch {
    return json({
      error: "ورود موقتاً امکان‌پذیر نیست. دوباره تلاش کنید."
    }, 503);
  }

  // ارسال کوکی امن
  return json(
    { ok: true },
    200,
    {
      "set-cookie": sessionCookie(token)
    }
  );
}
