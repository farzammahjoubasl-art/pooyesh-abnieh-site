
import { json, isAdmin } from "../../_shared.js";

function sessionResponse(authenticated) {
  return json(
    {
      authenticated: authenticated === true
    },
    200,
    {
      "cache-control": "no-store, private",
      "pragma": "no-cache",
      "vary": "Cookie"
    }
  );
}

export async function onRequestGet({ request, env }) {
  try {
    const authenticated = await isAdmin(
      request,
      env
    );

    return sessionResponse(authenticated);

  } catch {
    // در صورت بروز خطا، دسترسی تأیید نمی‌شود.
    return sessionResponse(false);
  }
}
