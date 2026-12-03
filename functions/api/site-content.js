import { json } from "../_shared.js";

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
  stories: []
};

export async function onRequestGet({ env }) {
  const data = env.POOYESH_KV
    ? await env.POOYESH_KV.get("site-content", "json").catch(() => null)
    : null;

  return json({
    ...defaults,
    ...(data || {}),
    stories: Array.isArray(data?.stories) ? data.stories : []
  }, 200, {
    "cache-control": "public, max-age=60"
  });
}
