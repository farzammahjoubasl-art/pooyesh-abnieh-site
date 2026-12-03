
import {
  json,
  validOrigin,
  clearSessionCookie
} from "../../_shared.js";

export async function onRequestPost({ request }) {
  try {
    // فقط درخواست معتبر از مبدأ خود سایت پذیرفته می‌شود.
    if (!validOrigin(request)) {
      return json(
        { error: "درخواست نامعتبر است." },
        403,
        { "cache-control": "no-store, private" }
      );
    }

    // پاک کردن کوکی نشست مدیر از مرورگر
    return json(
      { ok: true },
      200,
      {
        "set-cookie": clearSessionCookie,
        "cache-control": "no-store, private"
      }
    );
  } catch (error) {
    return json(
      { error: "خروج از پنل مدیریت انجام نشد." },
      500,
      { "cache-control": "no-store, private" }
    );
  }
}
