
import {
  json,
  validOrigin,
  clearSessionCookie
} from "../../_shared.js";

export async function onRequestPost({ request }) {
  // بررسی مبدأ درخواست
  if (!validOrigin(request)) {
    return json(
      { error: "درخواست نامعتبر است." },
      403
    );
  }

  // خروج و پاک‌کردن کوکی نشست
  return json(
    { ok: true },
    200,
    {
      "set-cookie": clearSessionCookie,
      "cache-control": "no-store, private"
    }
  );
}
