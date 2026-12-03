
import {
  json,
  validOrigin,
  clearSessionCookie,
  revokeSession
} from "../../_shared.js";

export async function onRequestPost({ request, env }) {
  try {
    // بررسی معتبر بودن مبدأ درخواست
    if (!validOrigin(request)) {
      return json(
        { error: "درخواست نامعتبر است." },
        403,
        {
          "cache-control": "no-store, private"
        }
      );
    }

    // ابطال نشست مدیر در KV
    await revokeSession(request, env);

    // پاک کردن کوکی نشست از مرورگر
    return json(
      { ok: true },
      200,
      {
        "set-cookie": clearSessionCookie,
        "cache-control": "no-store, private"
      }
    );

  } catch (error) {
    // در صورت شکست ابطال نشست، خروج موفق اعلام نمی‌شود
    return json(
      {
        error: "ابطال نشست انجام نشد. لطفاً دوباره تلاش کنید."
      },
      503,
      {
        "cache-control": "no-store, private"
      }
    );
  }
}
