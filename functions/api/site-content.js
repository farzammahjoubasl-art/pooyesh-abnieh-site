
import { json } from "../_shared.js";

const KEY = "site-content";

const MAX_IMAGE_CHARS = 2 * 1024 * 1024;
const MAX_STORY_CHARS = 2 * 1024 * 1024;
const MAX_TOTAL_MEDIA_CHARS = 23 * 1024 * 1024;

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
  services: [],
  projects: [],
  stories: []
};

const TEXT_LIMITS = {
  companyTitle: 200,
  brandName: 200,
  slogan: 300,
  heroTitle: 500,
  heroDescription: 3000,
  aboutTitle: 500,
  aboutText: 6000,
  phone: 100,
  email: 200,
  address: 1000,
  ceoName: 200,
  ceoRole: 200,
  ceoMessage: 3000
};

const IMAGE_PATTERN =
  /^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

const VIDEO_PATTERN =
  /^data:video\/(?:mp4|webm);base64,([A-Za-z0-9+/]+={0,2})$/;

function jsonResponse(data, status = 200) {
  return json(data, status, {
    "cache-control": "no-store, private",
    "pragma": "no-cache",
    "x-content-type-options": "nosniff"
  });
}

function cleanText(value, maxLength) {
  if (typeof value !== "string") {
    return "";
  }

  return value.slice(0, maxLength);
}

function cleanImage(
  value,
  maxLength = MAX_IMAGE_CHARS
) {
  if (
    typeof value !== "string" ||
    value.length > maxLength
  ) {
    return "";
  }

  const match = IMAGE_PATTERN.exec(value);

  if (!match) {
    return "";
  }

  return value;
}

function cleanMedia(
  value,
  type,
  maxLength = MAX_STORY_CHARS
) {
  if (
    typeof value !== "string" ||
    value.length > maxLength
  ) {
    return "";
  }

  const imageMatch = IMAGE_PATTERN.exec(value);
  const videoMatch = VIDEO_PATTERN.exec(value);

  if (
    type === "image" &&
    imageMatch
  ) {
    return value;
  }

  if (
    type === "video" &&
    videoMatch
  ) {
    return value;
  }

  return "";
}

function cleanItems(items) {
  if (!Array.isArray(items)) {
    return [];
  }

  return items.slice(0, 100).map((item) => {
    if (
      !item ||
      typeof item !== "object" ||
      Array.isArray(item)
    ) {
      return {
        title: "",
        description: "",
        image: ""
      };
    }

    return {
      title: cleanText(item.title, 1000),
      description: cleanText(
        item.description,
        12000
      ),
      image: cleanImage(item.image)
    };
  });
}

function cleanStories(stories) {
  if (!Array.isArray(stories)) {
    return [];
  }

  const seenIds = new Set();
  const result = [];

  for (const story of stories.slice(0, 8)) {
    if (
      !story ||
      typeof story !== "object" ||
      Array.isArray(story)
    ) {
      continue;
    }

    const id = story.id;

    if (
      typeof id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,80}$/.test(id) ||
      seenIds.has(id)
    ) {
      continue;
    }

    const type = story.type;

    if (
      type !== "image" &&
      type !== "video"
    ) {
      continue;
    }

    const dataUrl = cleanMedia(
      story.dataUrl,
      type
    );

    if (!dataUrl) {
      continue;
    }

    seenIds.add(id);

    result.push({
      id,
      title: cleanText(story.title, 120),
      type,
      dataUrl
    });
  }

  return result;
}

function publicContent(data) {
  const result = {
    ...defaults
  };

  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data)
  ) {
    return result;
  }

  // فقط فیلدهای عمومی مجاز هستند.
  for (const [field, maxLength] of Object.entries(
    TEXT_LIMITS
  )) {
    if (typeof data[field] === "string") {
      result[field] = cleanText(
        data[field],
        maxLength
      );
    }
  }

  result.logoDataUrl = cleanImage(
    data.logoDataUrl
  );

  result.ceoImageDataUrl = cleanImage(
    data.ceoImageDataUrl
  );

  result.services = cleanItems(
    data.services
  );

  result.projects = cleanItems(
    data.projects
  );

  result.stories = cleanStories(
    data.stories
  );

  return result;
}

function validateTotalMedia(data) {
  let total = 0;

  total += (data.logoDataUrl || "").length;
  total += (data.ceoImageDataUrl || "").length;

  for (const item of data.services) {
    total += (item.image || "").length;
  }

  for (const item of data.projects) {
    total += (item.image || "").length;
  }

  for (const story of data.stories) {
    total += (story.dataUrl || "").length;
  }

  return total <= MAX_TOTAL_MEDIA_CHARS;
}

export async function onRequestGet({ env }) {
  if (
    !env.POOYESH_KV ||
    typeof env.POOYESH_KV.get !== "function"
  ) {
    return jsonResponse(
      {
        error: "سرویس محتوای سایت در دسترس نیست."
      },
      503
    );
  }

  try {
    const data = await env.POOYESH_KV.get(
      KEY,
      "json"
    );

    const result = publicContent(data);

    if (!validateTotalMedia(result)) {
      return jsonResponse(
        {
          error: "حجم رسانه‌های سایت بیش از حد مجاز است."
        },
        503
      );
    }

    return jsonResponse(result);

  } catch {
    return jsonResponse(
      {
        error: "دریافت اطلاعات سایت با خطا مواجه شد."
      },
      503
    );
  }
}
