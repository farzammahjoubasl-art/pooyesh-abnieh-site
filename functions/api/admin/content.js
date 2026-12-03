
import {
  json,
  isAdmin,
  validOrigin
} from "../../_shared.js";

const KEY = "site-content";

const MAX_BODY_BYTES = 24 * 1024 * 1024;
const MAX_IMAGE_CHARS = 2 * 1024 * 1024;
const MAX_STORY_CHARS = 2 * 1024 * 1024;
const MAX_TOTAL_MEDIA_CHARS = 23 * 1024 * 1024;
const MAX_STORIES = 8;

const defaults = {
  companyTitle: "شرکت راه و ساختمانی",
  brandName: "پویش ابنیه تبریز",
  slogan: "مهندسی . ساخت . توسعه",
  heroTitle: "ساختن آینده، با مهندسی امروز.",
  heroDescription:
    "از ایده و طراحی تا اجرا و تحویل؛ همراه مطمئن شما در مسیر ساخت فضاهایی ماندگار، ایمن و ارزشمند.",
  aboutTitle: "هر پروژه، امضای مهندسی ماست.",
  aboutText:
    "در پویش ابنیه تبریز، ساخت‌وساز فقط کنار هم قرار دادن مصالح نیست؛ ترکیبی از دانش فنی، طراحی سنجیده و اجرای مسئولانه.",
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
      description:
        "بررسی نیازها، ایده‌پردازی و همراهی در تصمیم‌های فنی و معماری پروژه.",
      image: ""
    },
    {
      title: "اجرای ساختمان",
      description:
        "اجرای مراحل ساختمانی با نظارت دقیق بر جزئیات و کیفیت کار.",
      image: ""
    }
  ],
  projects: [
    {
      title: "اجرای سازه و ساختمان",
      description: "دقت در جزئیات، از پی تا سقف",
      image: ""
    }
  ],
  stories: []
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
  return json(
    { ok: false, error: message },
    status,
    {
      "cache-control": "no-store, private",
      "pragma": "no-cache"
    }
  );
}

// پاسخ موفق بدون کش
function success(data, status = 200) {
  return json(
    data,
    status,
    {
      "cache-control": "no-store, private",
      "pragma": "no-cache"
    }
  );
}

// بررسی امن نشست مدیر
async function checkAdmin(request, env) {
  try {
    const authenticated = await isAdmin(request, env);

    if (authenticated === true) {
      return { ok: true };
    }

    return {
      ok: false,
      response: error(
        "ابتدا وارد پنل مدیریت شوید.",
        401
      )
    };
  } catch {
    return {
      ok: false,
      response: error(
        "بررسی نشست مدیریت ناموفق بود.",
        503
      )
    };
  }
}

// خواندن بدنه درخواست با محدودیت واقعی حجم
async function readLimitedBody(request, maxBytes) {
  const contentLength =
    request.headers.get("Content-Length");

  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      return null;
    }

    const length = Number(contentLength);

    if (
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > maxBytes
    ) {
      return null;
    }
  }

  if (!request.body) {
    return null;
  }

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      total += value.byteLength;

      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {}

        return null;
      }

      chunks.push(value);
    }
  } catch {
    return null;
  } finally {
    try {
      reader.releaseLock();
    } catch {}
  }

  const bytes = new Uint8Array(total);
  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return new TextDecoder("utf-8", {
      fatal: true
    }).decode(bytes);
  } catch {
    return null;
  }
}

// اعتبارسنجی تصویر
function validateImage(value, fieldName) {
  if (
    value === undefined ||
    value === null ||
    value === ""
  ) {
    return "";
  }

  if (
    typeof value !== "string" ||
    value.length > MAX_IMAGE_CHARS
  ) {
    throw new Error(
      fieldName + ": حجم تصویر نامعتبر است."
    );
  }

  const pattern =
    /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

  if (!pattern.test(value)) {
    throw new Error(
      fieldName + ": فرمت تصویر معتبر نیست."
    );
  }

  return value;
}

// اعتبارسنجی عکس یا ویدئوی استوری
function validateMedia(value, type, fieldName) {
  if (
    typeof value !== "string" ||
    value.length > MAX_STORY_CHARS
  ) {
    throw new Error(
      fieldName + ": حجم فایل بیش از حد مجاز است."
    );
  }

  const imagePattern =
    /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

  const videoPattern =
    /^data:video\/(mp4|webm);base64,([A-Za-z0-9+/]+={0,2})$/;

  if (
    type === "image" &&
    !imagePattern.test(value)
  ) {
    throw new Error(
      fieldName + ": فرمت عکس معتبر نیست."
    );
  }

  if (
    type === "video" &&
    !videoPattern.test(value)
  ) {
    throw new Error(
      fieldName + ": فقط ویدئوی MP4 یا WebM مجاز است."
    );
  }

  if (
    type !== "image" &&
    type !== "video"
  ) {
    throw new Error(
      fieldName + ": نوع استوری معتبر نیست."
    );
  }

  return value;
}

// اعتبارسنجی خدمات و پروژه‌ها
function validateItems(items, fieldName) {
  if (
    !Array.isArray(items) ||
    items.length > 100
  ) {
    throw new Error(
      "فهرست " + fieldName + " نامعتبر است."
    );
  }

  return items.map((item, index) => {
    if (
      !item ||
      typeof item !== "object" ||
      Array.isArray(item)
    ) {
      throw new Error(
        fieldName +
        " شماره " +
        (index + 1) +
        " نامعتبر است."
      );
    }

    const title = item.title ?? "";
    const description = item.description ?? "";

    if (
      typeof title !== "string" ||
      title.length > 1000
    ) {
      throw new Error(
        "عنوان یکی از موارد " +
        fieldName +
        " نامعتبر است."
      );
    }

    if (
      typeof description !== "string" ||
      description.length > 12000
    ) {
      throw new Error(
        "توضیحات یکی از موارد " +
        fieldName +
        " نامعتبر است."
      );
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

// اعتبارسنجی استوری‌ها
function validateStories(stories) {
  if (
    !Array.isArray(stories) ||
    stories.length > MAX_STORIES
  ) {
    throw new Error(
      "حداکثر ۸ استوری می‌توان ثبت کرد."
    );
  }

  const ids = new Set();

  return stories.map((story, index) => {
    if (
      !story ||
      typeof story !== "object" ||
      Array.isArray(story)
    ) {
      throw new Error(
        "ساختار استوری شماره " +
        (index + 1) +
        " نامعتبر است."
      );
    }

    const id = story.id;
    const title = story.title ?? "";
    const type = story.type;

    if (
      typeof id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,80}$/.test(id) ||
      ids.has(id)
    ) {
      throw new Error(
        "شناسه استوری معتبر یا یکتا نیست."
      );
    }

    ids.add(id);

    if (
      typeof title !== "string" ||
      title.length > 120
    ) {
      throw new Error(
        "عنوان استوری نامعتبر است."
      );
    }

    return {
      id,
      title: title.trim(),
      type,
      dataUrl: validateMedia(
        story.dataUrl,
        type,
        "استوری شماره " + (index + 1)
      )
    };
  });
}

// پاک‌سازی و اعتبارسنجی ساختار محتوا
function sanitizeContent(data) {
  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data)
  ) {
    throw new Error(
      "ساختار محتوا نامعتبر است."
    );
  }

  const clean = {};

  for (const key of allowedTextFields) {
    if (data[key] === undefined) {
      continue;
    }

    if (
      typeof data[key] !== "string" ||
      data[key].length > 12000
    ) {
      throw new Error(
        "فیلد متنی " + key + " نامعتبر است."
      );
    }

    clean[key] = data[key].trim();
  }

  if (data.logoDataUrl !== undefined) {
    clean.logoDataUrl = validateImage(
      data.logoDataUrl,
      "لوگوی شرکت"
    );
  }

  if (data.ceoImageDataUrl !== undefined) {
    clean.ceoImageDataUrl = validateImage(
      data.ceoImageDataUrl,
      "تصویر مدیرعامل"
    );
  }

  if (data.services !== undefined) {
    clean.services = validateItems(
      data.services,
      "خدمات"
    );
  }

  if (data.projects !== undefined) {
    clean.projects = validateItems(
      data.projects,
      "پروژه‌ها"
    );
  }

  if (data.stories !== undefined) {
    clean.stories = validateStories(
      data.stories
    );
  }

  return clean;
}

// کنترل حجم رسانه‌های ذخیره‌شده
function validateTotalMedia(data) {
  let total = 0;

  total += (data.logoDataUrl || "").length;
  total += (data.ceoImageDataUrl || "").length;

  for (const item of data.services || []) {
    total += (item.image || "").length;
  }

  for (const item of data.projects || []) {
    total += (item.image || "").length;
  }

  for (const story of data.stories || []) {
    total += (story.dataUrl || "").length;
  }

  if (total > MAX_TOTAL_MEDIA_CHARS) {
    throw new Error(
      "حجم مجموع تصاویر و استوری‌ها بیش از ظرفیت مجاز است."
    );
  }
}

// بررسی نوع درخواست JSON
function isJsonRequest(request) {
  const contentType =
    request.headers.get("Content-Type") || "";

  return /^application\/json(?:\s*;|$)/i.test(
    contentType.trim()
  );
}

// GET: دریافت محتوا برای پنل مدیریت
export async function onRequestGet({ request, env }) {
  const auth = await checkAdmin(request, env);

  if (!auth.ok) {
    return auth.response;
  }

  if (!env.POOYESH_KV) {
    return error(
      "اتصال POOYESH_KV تنظیم نشده است.",
      503
    );
  }

  try {
    const stored = await env.POOYESH_KV.get(
      KEY,
      "json"
    );

    const clean = stored
      ? sanitizeContent(stored)
      : {};

    const result = {
      ...defaults,
      ...clean
    };

    validateTotalMedia(result);

    return success(result);

  } catch {
    return error(
      "خواندن یا اعتبارسنجی اطلاعات ذخیره‌شده ناموفق بود.",
      503
    );
  }
}

// PUT: ذخیره محتوای سایت
export async function onRequestPut({ request, env }) {
  const auth = await checkAdmin(request, env);

  if (!auth.ok) {
    return auth.response;
  }

  if (!validOrigin(request)) {
    return error(
      "درخواست نامعتبر است.",
      403
    );
  }

  if (!env.POOYESH_KV) {
    return error(
      "اتصال POOYESH_KV تنظیم نشده است.",
      503
    );
  }

  // بررسی نوع درخواست
  if (!isJsonRequest(request)) {
    return error(
      "نوع درخواست معتبر نیست.",
      415
    );
  }

  // خواندن محدودشده بدنه
  const raw = await readLimitedBody(
    request,
    MAX_BODY_BYTES
  );

  if (raw === null) {
    return error(
      "حجم یا ساختار درخواست نامعتبر است.",
      413
    );
  }

  let data;

  try {
    data = JSON.parse(raw);
  } catch {
    return error(
      "ساختار اطلاعات نامعتبر است.",
      400
    );
  }

  let clean;

  try {
    clean = sanitizeContent(data);
  } catch (e) {
    return error(
      e.message || "اطلاعات ارسالی نامعتبر است.",
      400
    );
  }

  // خواندن اطلاعات قبلی برای حفظ فیلدهای ارسال‌نشده
  let previous;

  try {
    previous = await env.POOYESH_KV.get(
      KEY,
      "json"
    );
  } catch {
    return error(
      "خواندن اطلاعات قبلی ناموفق بود؛ اطلاعات قبلی حفظ شده‌اند.",
      503
    );
  }

  let previousClean = {};

  try {
    if (previous !== null) {
      previousClean = sanitizeContent(previous);
    }
  } catch {
    return error(
      "اطلاعات قبلی ساختار معتبری ندارند؛ ذخیره متوقف شد.",
      503
    );
  }

  // ادغام اطلاعات قبلی و تغییرات جدید
  const finalData = {
    ...defaults,
    ...previousClean,
    ...clean
  };

  try {
    validateTotalMedia(finalData);
  } catch (e) {
    return error(
      e.message,
      413
    );
  }

  const finalJSON = JSON.stringify(finalData);

  const finalSize = new TextEncoder().encode(
    finalJSON
  ).byteLength;

  if (finalSize > MAX_BODY_BYTES) {
    return error(
      "حجم نهایی اطلاعات برای ذخیره در KV بیش از حد مجاز است.",
      413
    );
  }

  // ذخیره نهایی
  try {
    await env.POOYESH_KV.put(
      KEY,
      finalJSON
    );

    return success({
      ok: true,
      message: "اطلاعات با موفقیت ذخیره شد.",
      savedAt: new Date().toISOString()
    });

  } catch {
    return error(
      "ذخیره‌سازی در Cloudflare KV ناموفق بود.",
      500
    );
  }
}
