
export async function onRequest({ request, next }) {
  const url = new URL(request.url);

  if (
    url.hostname === "admin.pouyeshabnieh.ir" &&
    url.pathname === "/"
  ) {
    url.pathname = "/admin/";
    return Response.redirect(url.toString(), 302);
  }

  return next();
}
