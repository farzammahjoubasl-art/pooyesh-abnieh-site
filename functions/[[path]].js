// On the dedicated admin subdomain, serve the admin interface at the domain root.
// All other paths continue through the normal Cloudflare Pages asset/function router.
export async function onRequest({ request, next }) {
  const url = new URL(request.url);
  if (url.hostname.toLowerCase() === "admin.pouyeshabnieh.ir" && (url.pathname === "/" || url.pathname === "/admin")) {
    url.pathname = "/admin.html";
    return next(new Request(url, request));
  }
  return next();
}
