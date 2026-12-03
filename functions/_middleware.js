
function applySecurityHeaders(response, url) {
  const headers = new Headers(response.headers);

  // هدرهای امنیتی عمومی
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set(
    "Referrer-Policy",
    "strict-origin-when-cross-origin"
  );
  headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
  );

  // جلوگیری از ذخیره اطلاعات حساس پنل و API
  if (
    url.hostname === "admin.pouyeshabnieh.ir" ||
    url.pathname.startsWith("/api/")
  ) {
    headers.set("Cache-Control", "no-store, private");
    headers.set("Pragma", "no-cache");
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

export async function onRequest({ request, next }) {
  const url = new URL(request.url);

  // هدایت صفحه اصلی دامنه مدیریت
  if (
    url.hostname === "admin.pouyeshabnieh.ir" &&
    url.pathname === "/"
  ) {
    url.pathname = "/admin/";

    const redirectResponse = Response.redirect(
      url.toString(),
      302
    );

    return applySecurityHeaders(redirectResponse, url);
  }

  // دریافت پاسخ اصلی سایت
  const response = await next();

  // اعمال هدرهای امنیتی روی پاسخ
  return applySecurityHeaders(response, url);
}
