
import { json, isAdmin, validOrigin } from "../../_shared.js";

const KEY = "site-content";

// Cloudflare KV maximum value is 25 MiB.
// Keep a safety margin below that limit.
const MAX_BODY_BYTES = 24 * 1024 * 1024;
const MAX_IMAGE_CHARS = 2 * 1024 * 1024;
const MAX_TOTAL_IMAGE_CHARS = 23 * 1024 * 1024;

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
      description: "بررسی نیازها، ایده‌پردازی و همراهی در تصمیم‌های فنی و معماری پروژه.",
      image: ""
    },
    {
      title: "اجرای ساختمان",
      description: "اجرای مراحل ساختمانی با نظارت دقیق بر جزئیات و کیفیت کار.",
      image: ""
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

const allowedTextFields = [
  "companyTitle",
  "brandName",
  "slogan",
  "heroTitle",
  "heroDescription",
  "aboutTitle",
  "aboutText",
  "phone",
  "email",
  "address",
  "ceoName",
  "ceoRole",
  "ceoMessage"
];

function error(message, status = 400) {
  return json({ ok: false, error: message }, status);
}

function validateImage(value, fieldName) {
  if (value === undefined || value === null || value === "") {
    return "";
  }

  if (typeof value !== "string") {
    throw new Error(fieldName + ": ساختار تصویر نامعتبر است.");
  }

  if (value.length > MAX_IMAGE_CHARS) {
    throw new Error(fieldName + ": حجم تصویر بیش از حد مجاز است.");
  }

  const pattern =
    /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

  if (!pattern.test(value)) {
    throw new Error(fieldName + ": فرمت تصویر معتبر نیست.");
  }

  return value;
}

function validateItems(items, fieldName) {
  if (!Array.isArray(items) || items.length > 100) {
    throw new Error("فهرست " + fieldName + " نامعتبر است.");
  }

  return items.map((item, index) => {
    if (
      !item ||
      typeof item !== "object" ||
      Array.isArray(item)
    ) {
      throw new Error(
        fieldName + " شماره " + (index + 1) + " نامعتبر است."
      );
    }

    const title = item.title ?? "";
    const description = item.description ?? "";

    if (
      typeof title !== "string" ||
      title.length > 1000
    ) {
      throw new Error("عنوان یکی از موارد " + fieldName + " نامعتبر است.");
    }

    if (
      typeof description !== "string" ||
      description.length > 12000
    ) {
      throw new Error("توضیحات یکی از موارد " + fieldName + " نامعتبر است.");
    }

    return {
      title: title.trim(),
      description: description.trim(),
      image: validateImage(
        item.image,
        fieldName + " شماره " + (index + 1)
      )
    };
  });
}

// GET: Read content for the admin panel.
export async function onRequestGet({ request, env }) {
  if (!await isAdmin(request, env)) {
    return error("ابتدا وارد پنل مدیریت شوید.", 401);
  }

  if (!env.POOYESH_KV) {
    return error("اتصال POOYESH_KV تنظیم نشده است.", 503);
  }

  try {
    const data = await env.POOYESH_KV.get(KEY, "json");

    return json({
      ...defaults,
      ...(data || {})
    });

  } catch (e) {
    return error("خواندن اطلاعات از فضای ذخیره‌سازی ناموفق بود.", 503);
  }
}

// PUT: Save website content.
export async function onRequestPut({ request, env }) {
  if (!await isAdmin(request, env)) {
    return error("ابتدا وارد پنل مدیریت شوید.", 401);
  }

  if (!validOrigin(request)) {
    return error("درخواست نامعتبر است.", 403);
  }

  if (!env.POOYESH_KV) {
    return error("اتصال POOYESH_KV تنظیم نشده است.", 503);
  }

  const contentLength = Number(
    request.headers.get("content-length") || 0
  );

  if (contentLength > MAX_BODY_BYTES) {
    return error("حجم اطلاعات بیش از حد مجاز است.", 413);
  }

  let raw;

  try {
    raw = await request.text();
  } catch (e) {
    return error("دریافت اطلاعات ناموفق بود.", 400);
  }

  const bodySize = new TextEncoder().encode(raw).byteLength;

  if (bodySize > MAX_BODY_BYTES) {
    return error("حجم اطلاعات بیش از حد مجاز است.", 413);
  }

  let data;

  try {
    data = JSON.parse(raw || "{}");
  } catch (e) {
    return error("ساختار اطلاعات نامعتبر است.", 400);
  }

  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data)
  ) {
    return error("ساختار اطلاعات نامعتبر است.", 400);
  }

  const clean = {};

  try {
    // Validate text fields.
    for (const key of allowedTextFields) {
      if (data[key] === undefined) continue;

      if (
        typeof data[key] !== "string" ||
        data[key].length > 12000
      ) {
        throw new Error(
          "فیلد متنی " + key + " نامعتبر یا بیش از حد طولانی است."
        );
      }

      clean[key] = data[key].trim();
    }

    // Validate company logo.
    if (data.logoDataUrl !== undefined) {
      clean.logoDataUrl = validateImage(
        data.logoDataUrl,
        "لوگوی شرکت"
      );
    }

    // Validate CEO image.
    if (data.ceoImageDataUrl !== undefined) {
      clean.ceoImageDataUrl = validateImage(
        data.ceoImageDataUrl,
        "تصویر مدیرعامل"
      );
    }

    // Validate service images and information.
    if (data.services !== undefined) {
      clean.services = validateItems(
        data.services,
        "خدمات"
      );
    }

    // Validate project images and information.
    if (data.projects !== undefined) {
      clean.projects = validateItems(
        data.projects,
        "پروژه‌ها"
      );
    }

    // Check total image data size.
    let totalImages = 0;

    totalImages += (clean.logoDataUrl || "").length;
    totalImages += (clean.ceoImageDataUrl || "").length;

    for (const item of clean.services || []) {
      totalImages += item.image.length;
    }

    for (const item of clean.projects || []) {
      totalImages += item.image.length;
    }

    if (totalImages > MAX_TOTAL_IMAGE_CHARS) {
      throw new Error(
        "حجم مجموع تصاویر بیش از ظرفیت مجاز است. تصاویر را کوچک‌تر انتخاب کنید."
      );
    }

  } catch (e) {
    return error(e.message || "اطلاعات ارسالی نامعتبر است.", 400);
  }

  // Read previous content before updating.
  let previous;

  try {
    previous = await env.POOYESH_KV.get(KEY, "json");
  } catch (e) {
    return error("خواندن اطلاعات قبلی ناموفق بود؛ اطلاعات قبلی حفظ شده‌اند.", 503);
  }

  const finalData = {
    ...defaults,
    ...(previous || {}),
    ...clean
  };

  const finalJSON = JSON.stringify(finalData);
  const finalSize = new TextEncoder().encode(finalJSON).byteLength;

  if (finalSize > MAX_BODY_BYTES) {
    return error(
      "حجم نهایی اطلاعات برای ذخیره در KV بیش از حد مجاز است.",
      413
    );
  }

  // Save to Cloudflare KV.
  try {
    await env.POOYESH_KV.put(KEY, finalJSON);

    return json({
      ok: true,
      message: "اطلاعات با موفقیت ذخیره شد.",
      savedAt: new Date().toISOString()
    });

  } catch (e) {
    return error(
      "ذخیره‌سازی در Cloudflare KV ناموفق بود. اطلاعات قبلی تغییر نکرده‌اند.",
      500
    );
  }
}
