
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

export async function onRequestGet({ request, env }) {
  if (!await isAdmin(request, env)) {
    return json({ error: "ابتدا وارد پنل مدیریت شوید." }, 401);
  }

  if (!env.POOYESH_KV) return json(defaults);

  const data = await env.POOYESH_KV.get(KEY, "json").catch(() => null);
  return json(data || defaults);
}

export async function onRequestPut({ request, env }) {
  if (!await isAdmin(request, env)) {
    return json({ error: "ابتدا وارد پنل مدیریت شوید." }, 401);
  }

  if (!validOrigin(request)) {
    return json({ error: "درخواست نامعتبر است." }, 403);
  }

  if (!env.POOYESH_KV) {
    return json({ error: "اتصال POOYESH_KV تنظیم نشده است." }, 503);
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

  for (const k of allowed) {
    if (data[k] !== undefined) clean[k] = data[k];
  }

  const textFields = [
    "companyTitle", "brandName", "slogan",
    "heroTitle", "heroDescription",
    "aboutTitle", "aboutText",
    "phone", "email", "address",
    "ceoName", "ceoRole", "ceoMessage"
  ];

  for (const k of textFields) {
    if (
      clean[k] !== undefined &&
      (typeof clean[k] !== "string" || clean[k].length > 12000)
    ) {
      return json({ error: "یکی از فیلدهای متنی نامعتبر یا بیش از حد طولانی است." }, 400);
    }
  }

  for (const k of ["services", "projects"]) {
    if (
      clean[k] !== undefined &&
      (
        !Array.isArray(clean[k]) ||
        clean[k].length > 100 ||
        clean[k].some(x => !x || typeof x !== "object" || Array.isArray(x))
      )
    ) {
      return json({ error: "فهرست خدمات یا پروژه‌ها نامعتبر است." }, 400);
    }
  }

  if (
    clean.logoDataUrl &&
    (
      typeof clean.logoDataUrl !== "string" ||
      clean.logoDataUrl.length > 700000 ||
      !imagePattern.test(clean.logoDataUrl)
    )
  ) {
    return json({ error: "فرمت یا حجم لوگو نامعتبر است." }, 400);
  }

  if (
    clean.ceoImageDataUrl &&
    (
      typeof clean.ceoImageDataUrl !== "string" ||
      clean.ceoImageDataUrl.length > 560000 ||
      !imagePattern.test(clean.ceoImageDataUrl)
    )
  ) {
    return json({ error: "فرمت یا حجم عکس مدیرعامل نامعتبر است؛ حداکثر ۴۰۰ کیلوبایت." }, 400);
  }

  let newImagesSize = 0;

  for (const listName of ["services", "projects"]) {
    if (!clean[listName]) continue;

    for (const item of clean[listName]) {
      if (item.image === undefined || item.image === "") continue;

      if (typeof item.image !== "string" || item.image.length > 160000) {
        return json({ error: "حجم یا ساختار یکی از عکس‌های خدمات یا پروژه‌ها نامعتبر است." }, 400);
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
      error: "حجم مجموع عکس‌های جدید زیاد است. لطفاً تعداد عکس‌ها را کمتر یا آن‌ها را فشرده‌تر کنید."
    }, 413);
  }

  const previous = await env.POOYESH_KV.get(KEY, "json").catch(() => null) || defaults;

  await env.POOYESH_KV.put(
    KEY,
    JSON.stringify({ ...previous, ...clean })
  );

  return json({
    ok: true,
    savedAt: new Date().toISOString()
  });
}
