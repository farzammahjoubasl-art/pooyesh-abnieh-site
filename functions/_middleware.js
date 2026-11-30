
export async function onRequest({ request, next }) {
  const url = new URL(request.url);

  if (
    url.hostname.toLowerCase() === "admin.pouyeshabnieh.ir" &&
    (url.pathname === "/" || url.pathname === "/admin")
  ) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: "/admin.html"
      }
    });
  }

  return next();
}
