import { json, validOrigin, clearSessionCookie } from "../../_shared.js";
export async function onRequestPost({ request }) {
  if (!validOrigin(request)) return json({ error: "درخواست نامعتبر است." }, 403);
  return json({ ok: true }, 200, { "set-cookie": clearSessionCookie });
}
