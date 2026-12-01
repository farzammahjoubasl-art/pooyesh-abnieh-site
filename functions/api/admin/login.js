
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

export async function onRequestPost({ request, env }) {
  // بررسی مبدأ درخواست
  if (!validOrigin(request)) {
    return json({ error: "درخواست نامعتبر است." }, 403);
  }

  // بررسی تنظیمات ذخیره‌سازی
  if (!env.POOYESH_KV) {
    return json({
      error: "اتصال فضای ذخیره‌سازی POOYESH_KV تنظیم نشده است."
    }, 503);
  }

  const {
    ADMIN_USERNAME,
    ADMIN_PASSWORD,
    SESSION_SECRET,
    TURNSTILE_SECRET_KEY
  } = env;

  // بررسی تنظیمات امنیتی
  if (
    !ADMIN_USERNAME ||
    !ADMIN_PASSWORD ||
    ADMIN_PASSWORD.length < 14 ||
    !SESSION_SECRET ||
    SESSION_SECRET.length < 32 ||
    !TURNSTILE_SECRET_KEY
  ) {
    return json({
      error: "تنظیمات امنیتی مدیر در Cloudflare Pages کامل نیست."
    }, 503);
  }

  // محدودیت حجم درخواست
  const raw = await request.text();

  if (raw.length > 4096) {
    return json({ error: "درخواست بیش از حد بزرگ است." }, 413);
  }

  // خواندن اطلاعات ورود
  let body;

  try {
    body = JSON.parse(raw || "{}");
  } catch {
    return json({ error: "اطلاعات ورود نامعتبر است." }, 400);
  }

  const username = String(body.username || "").slice(0, 100);
  const password = String(body.password || "").slice(0, 200);
  const turnstileToken = String(body.turnstileToken || "");

  if (!username || !password || !turnstileToken || turnstileToken.length > 2048) {
    return json({
      error: "نام کاربری، رمز عبور و تأیید امنیتی الزامی هستند."
    }, 400);
  }

  // محدودیت تلاش ورود بر اساس IP
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const key = "login-attempts:" + await sha256Hex(ip);
  const now = Date.now();

  let attempts = await env.POOYESH_KV.get(key, "json").catch(() => null);

  if (
    !attempts ||
    !Number.isFinite(attempts.start) ||
    !Number.isFinite(attempts.count) ||
    now - attempts.start > 15 * 60 * 1000
  ) {
    attempts = { start: now, count: 0 };
  }

  if (attempts.count >= 8) {
    return json({
      error: "تعداد تلاش‌ها زیاد است. ۱۵ دقیقه دیگر دوباره امتحان کنید."
    }, 429);
  }

  // اعتبارسنجی واقعی Cloudflare Turnstile
  let verification;

  try {
    const formData = new URLSearchParams();

    formData.set("secret", TURNSTILE_SECRET_KEY);
    formData.set("response", turnstileToken);

    if (ip !== "unknown") {
      formData.set("remoteip", ip);
    }

    const verifyResponse = await fetch(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: formData.toString()
    });

    if (!verifyResponse.ok) {
      return json({
        error: "ارتباط با سرویس امنیتی Cloudflare برقرار نشد."
      }, 503);
    }

    verification = await verifyResponse.json();

  } catch (error) {
    return json({
      error: "بررسی امنیتی موقتاً در دسترس نیست. دوباره تلاش کنید."
    }, 503);
  }

  // بررسی نتیجه و اعتبار توکن
  const captchaValid =
    verification &&
    verification.success === true &&
    verification.hostname === EXPECTED_HOSTNAME &&
    verification.action === EXPECTED_ACTION;

  if (!captchaValid) {
    attempts.count++;

    await env.POOYESH_KV.put(
      key,
      JSON.stringify(attempts),
      { expirationTtl: 960 }
    );

    return json({
      error: "تأیید امنیتی معتبر نیست. لطفاً دوباره کپچا را انجام دهید."
    }, 403);
  }

  // بررسی نام کاربری و رمز عبور
  const okUser = username === ADMIN_USERNAME;
  const okPass = await constantTimeTextEqual(
    password,
    ADMIN_PASSWORD
  );

  if (!okUser || !okPass) {
    attempts.count++;

    await env.POOYESH_KV.put(
      key,
      JSON.stringify(attempts),
      { expirationTtl: 960 }
    );

    return json({
      error: "نام کاربری یا رمز عبور اشتباه است."
    }, 401);
  }

  // ورود موفق
  await env.POOYESH_KV.delete(key);

  const token = await makeSession(username, env);

  return json(
    { ok: true },
    200,
    { "set-cookie": sessionCookie(token) }
  );
}
