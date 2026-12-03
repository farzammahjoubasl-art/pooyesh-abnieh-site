
import { json, isAdmin } from "../../_shared.js";

export async function onRequestGet({ request, env }) {
  try {
    const authenticated = await isAdmin(request, env);

    return json(
      {
        authenticated: authenticated === true
      },
      200,
      {
        "cache-control": "no-store, private"
      }
    );
  } catch (error) {
    return json(
      {
        authenticated: false
      },
      401,
      {
        "cache-control": "no-store, private"
      }
    );
  }
}
