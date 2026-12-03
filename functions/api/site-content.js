
import { json } from "../_shared.js";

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
  /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

const MEDIA_PATTERN =
  /^data:(?:image\/(?:png|jpeg|webp)|video\/(?:mp4|webm));base64,[A-Za-z0-9+/]+={0,2}$/;

function cleanText(value, maxLength) {
  if (typeof value !== "string") return "";
  return value.slice(0, maxLength);
}

function cleanImage(value, maxLength = 2 * 1024 * 1024) {
  if (
    typeof value !== "string" ||
    value.length > maxLength ||
    !IMAGE_PATTERN.test(value)
  ) {
    return "";
  }

  return value;
}

function cleanMedia(value, maxLength = 2 * 1024 * 1024) {
  if (
    typeof value !== "string" ||
    value.length > maxLength ||
    !MEDIA_PATTERN.test(value)
  ) {
    return "";
  }

  return value;
}

function cleanItems(items) {
  if (!Array.isArray(items)) return [];

  return items.slice(0, 100).map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return {
        title: "",
        description: "",
        image: ""
      };
    }

    return {
      title: cleanText(item.title, 1000),
      description: cleanText(item.description, 12000),
      image: cleanImage(item.image)
    };
  });
}

function cleanStories(stories) {
  if (!Array.isArray(stories)) return [];

  const seenIds = new Set();

  return stories.slice(0, 8).map((story) => {
    if (!story || typeof story !== "object" || Array.isArray(story)) {
      return null;
    }

    const id =
      typeof story.id === "string" &&
      /^[a-zA-Z0-9_-]{1,80}$/.test(story.id)
        ? story.id
        : "";

    if (!id || seenIds.has(id)) return null;

    seenIds.add(id);

    const type =
      story.type === "video" ? "video" :
      story.type === "image" ? "image" :
      "";

    if (!type) return null;

    const dataUrl = cleanMedia(story.dataUrl);

    if (!dataUrl) return null;

    if (
      type === "image" &&
      !dataUrl.startsWith("data:image/")
    ) {
      return null;
    }

    if (
      type === "video" &&
      !dataUrl.startsWith("data:video/")
    ) {
      return null;
    }

    return {
      id,
      title: cleanText(story.title, 120),
      type,
      dataUrl
    };
  }).filter(Boolean);
}

function publicContent(data) {
  const result = { ...defaults };

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return result;
  }

  for (const [field, maxLength] of Object.entries(TEXT_LIMITS)) {
    if (typeof data[field] === "string") {
      result[field] = cleanText(data[field], maxLength);
    }
  }

  result.logoDataUrl = cleanImage(data.logoDataUrl);
  result.ceoImageDataUrl = cleanImage(data.ceoImageDataUrl);

  result.services = cleanItems(data.services);
  result.projects = cleanItems(data.projects);
  result.stories = cleanStories(data.stories);

  return result;
}

export async function onRequestGet({ env }) {
  if (!env.POOYESH_KV) {
    return json(
      { error: "سرویس محتوای سایت در دسترس نیست." },
      503,
      { "cache-control": "no-store" }
    );
  }

  try {
    const data = await env.POOYESH_KV.get("site-content", "json");

    return json(
      publicContent(data),
      200,
      { "cache-control": "public, max-age=60" }
    );
  } catch (error) {
    return json(
      { error: "دریافت اطلاعات سایت با خطا مواجه شد." },
      503,
      { "cache-control": "no-store" }
    );
  }
}
