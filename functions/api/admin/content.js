
import { json, isAdmin, validOrigin } from "../../_shared.js";

const KEY = "site-content";

const defaults = {
  companyTitle: "شرکت راه و ساختمانی",
  brandName: "پویش ابنیه تبریز",
  slogan: "مهندسی . ساخت . توسعه",
  heroTitle: "ساختن آینده، با مهندسی امروز.",
  heroDescription: "از ایده و طراحی تا اجرا و تحویل؛ همراه مطمئن شما در مسیر ساخت فضاهایی ماندگار، ایمن و ارزشمند.",
  aboutTitle: "هر پروژه، امضای مهندسی ماست.",
  aboutText: "در پویش ابنیه تبریز، ساخت‌وساز فقط کنار هم قرار دادن مصالح نیست؛ ترکیبی از دانش فنی، طراحی سنجیده و اجرای مسئولانه.",
  phone: "",
  email: "",
  address: "تبریز و مناطق اطراف",
  logoDataUrl: "",
  ceoName: "",
  ceoRole: "",
  ceoMessage: "",
  ceoImageDataUrl: "",
  services: [
    {
      title: "طراحی و مشاوره مهندسی",
      description: "بررسی نیازها، ایده‌پردازی و همراهی در تصمیم‌های فنی و معماری پروژه."
    },
    {
      title: "اجرای ساختمان",
      description: "اجرای مراحل ساختمانی با نظارت دقیق بر جزئیات و کیفیت کار."
    }
  ],
  projects: [
    {
      title: "اجرای سازه و ساختمان",
      description: "دقت در جزئیات، از پی تا سقف",
      image: ""
    }
  ]
};

const imagePattern = /^data:image\/(png|jpeg|webp);base64,/;

function storageError(error) {
  return json({
    error: "خطا در دسترسی به فضای ذخیره‌سازی.",
    detail: String(error?.message || error || "Unknown error")
  }, 503);
}

export async function onRequestGet({ request, env }) {
  if (!await isAdmin(request, env)) {
    return json({ error: "ابتدا وارد پنل مدیریت شوید." }, 401);
  }

  if (!env.POOYESH_KV) {
    return json({
      error: "اتصال POOYESH_KV تنظیم نشده است.",
      diagnostic: "binding_missing"
    }, 503);
  }

  try {
    const data = await env.POOYESH_KV.get(KEY, "json");
    return json(data || defaults);
  } catch (error) {
    return storageError(error);
  }
}

export async function onRequestPut({ request, env }) {
  if (!await isAdmin(request, env)) {
    return json({ error: "ابتدا وارد پنل مدیریت شوید." }, 401);
  }

  if (!validOrigin(request)) {
    return json({ error: "درخواست نامعتبر است." }, 403);
  }

  if (!env.POOYESH_KV) {
    return json({
      error: "اتصال POOYESH_KV تنظیم نشده است.",
      diagnostic: "binding_missing"
    }, 503);
  }

  const raw = await request.text();

  if (raw.length > 900000) {
    return json({ error: "حجم اطلاعات بیش از حد مجاز است." }, 413);
  }

  let data;

  try {
    data = JSON.parse(raw || "{}");
  } catch {
    return json({ error: "ساختار اطلاعات نامعتبر است." }, 400);
  }

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return json({ error: "ساختار اطلاعات نامعتبر است." }, 400);
  }

  const allowed = [
    "companyTitle", "brandName", "slogan",
    "heroTitle", "heroDescription",
    "aboutTitle", "aboutText",
    "phone", "email", "address",
    "logoDataUrl", "services", "projects",
    "ceoName", "ceoRole", "ceoMessage",
    "ceoImageDataUrl"
  ];

  const clean = {};

  for (const key of allowed) {
    if (data[key] !== undefined) clean[key] = data[key];
  }

  const textFields = [
    "companyTitle", "brandName", "slogan",
    "heroTitle", "heroDescription",
    "aboutTitle", "aboutText",
    "phone", "email", "address",
    "ceoName", "ceoRole", "ceoMessage"
  ];

  for (const key of textFields) {
    if (
      clean[key] !== undefined &&
      (typeof clean[key] !== "string" || clean[key].length > 12000)
    ) {
      return json({ error: "یکی از فیلدهای متنی نامعتبر یا بیش از حد طولانی است." }, 400);
    }
  }

  for (const key of ["services", "projects"]) {
    if (
      clean[key] !== undefined &&
      (
        !Array.isArray(clean[key]) ||
        clean[key].length > 100 ||
        clean[key].some(item => !item || typeof item !== "object" || Array.isArray(item))
      )
    ) {
      return json({ error: "فهرست خدمات یا پروژه‌ها نامعتبر است." }, 400);
    }
  }

  for (const key of ["logoDataUrl", "ceoImageDataUrl"]) {
    const value = clean[key];
    const maxLength = key === "logoDataUrl" ? 700000 : 560000;

    if (
      value !== undefined &&
      value !== "" &&
      (
        typeof value !== "string" ||
        value.length > maxLength ||
        !imagePattern.test(value)
      )
    ) {
      return json({ error: "فرمت یا حجم تصویر نامعتبر است." }, 400);
    }
  }

  let newImagesSize = 0;

  for (const listName of ["services", "projects"]) {
    if (!clean[listName]) continue;

    for (const item of clean[listName]) {
      if (item.image === undefined || item.image === "") continue;

      if (typeof item.image !== "string" || item.image.length > 160000) {
        return json({ error: "حجم یا ساختار یکی از عکس‌ها نامعتبر است." }, 400);
      }

      if (item.image.startsWith("data:")) {
        if (!imagePattern.test(item.image)) {
          return json({ error: "فرمت عکس باید PNG، JPG یا WebP باشد." }, 400);
        }

        newImagesSize += item.image.length;
      }
    }
  }

  if (newImagesSize > 350000) {
    return json({
      error: "حجم مجموع عکس‌های جدید زیاد است. عکس‌ها را فشرده کنید."
    }, 413);
  }

  try {
    const previous = await env.POOYESH_KV.get(KEY, "json") || defaults;

    await env.POOYESH_KV.put(
      KEY,
      JSON.stringify({ ...previous, ...clean })
    );

    return json({
      ok: true,
      savedAt: new Date().toISOString()
    });
  } catch (error) {
    return storageError(error);
  }
}
