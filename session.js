import { json, isAdmin } from "../../_shared.js";
export async function onRequestGet({ request, env }) {
  return json({ authenticated: await isAdmin(request, env) });
}
