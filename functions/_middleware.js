
export async function onRequest({ request, next }) {
  const url = new URL(request.url);

  // هدایت صفحه اصلی دامنه مدیریت
  if (
    url.hostname === "admin.pouyeshabnieh.ir" &&
    url.pathname === "/"
  ) {
    url.pathname = "/admin/";

    return Response.redirect(
      url.toString(),
      302
    );
  }

  // دریافت پاسخ اصلی
  const response = await next();

  // افزودن هدرهای امنیتی
  const headers = new Headers(response.headers);

  headers.set(
    "X-Content-Type-Options",
    "nosniff"
  );

  headers.set(
    "X-Frame-Options",
    "DENY"
  );

  headers.set(
    "Referrer-Policy",
    "strict-origin-when-cross-origin"
  );

  headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
  );

  // جلوگیری از کش اطلاعات پنل مدیریت و API
  if (
    url.hostname === "admin.pouyeshabnieh.ir" ||
    url.pathname.startsWith("/api/")
  ) {
    headers.set(
      "Cache-Control",
      "no-store, private"
    );

    headers.set(
      "Pragma",
      "no-cache"
    );
  }

  // جلوگیری از دست‌کاری پاسخ‌های غیرمجاز
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}
