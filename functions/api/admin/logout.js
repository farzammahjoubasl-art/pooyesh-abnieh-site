
import {
  json,
  validOrigin,
  clearSessionCookie,
  revokeSession
} from "../../_shared.js";

export async function onRequestPost({ request, env }) {
  // بررسی مبدأ درخواست
  if (!validOrigin(request)) {
    return json(
      { error: "درخواست نامعتبر است." },
      403,
      {
        "cache-control": "no-store, private"
      }
    );
  }

  try {
    // ابطال نشست در سمت سرور
    await revokeSession(request, env);

    // پاک‌کردن کوکی نشست
    return json(
      { ok: true },
      200,
      {
        "set-cookie": clearSessionCookie,
        "cache-control": "no-store, private",
        "pragma": "no-cache"
      }
    );
  } catch (error) {
    return json(
      { error: "ابطال نشست انجام نشد. لطفاً دوباره تلاش کنید." },
      503,
      {
        "cache-control": "no-store, private",
        "pragma": "no-cache"
      }
    );
  }
}
