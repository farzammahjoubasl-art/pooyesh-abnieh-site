import { json, validOrigin, makeSession, sessionCookie, sha256Hex, constantTimeTextEqual } from "../../_shared.js";

export async function onRequestPost({ request, env }) {
  if (!validOrigin(request)) return json({ error: "درخواست نامعتبر است." }, 403);
  if (!env.POOYESH_KV) return json({ error: "اتصال فضای ذخیره‌سازی POOYESH_KV تنظیم نشده است." }, 503);
  const { ADMIN_USERNAME, ADMIN_PASSWORD, SESSION_SECRET } = env;
  if (!ADMIN_USERNAME || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 14 || !SESSION_SECRET || SESSION_SECRET.length < 32) {
    return json({ error: "تنظیمات امنیتی مدیر در Cloudflare Pages کامل نیست." }, 503);
  }
  const raw = await request.text();
  if (raw.length > 4096) return json({ error: "درخواست بیش از حد بزرگ است." }, 413);
  let body;
  try { body = JSON.parse(raw || "{}"); } catch { return json({ error: "اطلاعات ورود نامعتبر است." }, 400); }
  const username = String(body.username || "").slice(0, 100);
  const password = String(body.password || "").slice(0, 200);
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const key = "login-attempts:" + await sha256Hex(ip);
  const now = Date.now();
  let attempts = await env.POOYESH_KV.get(key, "json").catch(() => null);
  if (!attempts || now - attempts.start > 15 * 60 * 1000) attempts = { start: now, count: 0 };
  if (attempts.count >= 8) return json({ error: "تعداد تلاش‌ها زیاد است. ۱۵ دقیقه دیگر دوباره امتحان کنید." }, 429);
  const okUser = username === ADMIN_USERNAME;
  const okPass = await constantTimeTextEqual(password, ADMIN_PASSWORD);
  if (!okUser || !okPass) {
    attempts.count++;
    await env.POOYESH_KV.put(key, JSON.stringify(attempts), { expirationTtl: 960 });
    return json({ error: "نام کاربری یا رمز عبور اشتباه است." }, 401);
  }
  await env.POOYESH_KV.delete(key);
  const token = await makeSession(username, env);
  return json({ ok: true }, 200, { "set-cookie": sessionCookie(token) });
}
