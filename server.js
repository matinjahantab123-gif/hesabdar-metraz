import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";

const app = express();
app.use(express.json({limit:"12mb"}));
app.use(express.static("public"));

app.post("/api/read-meter-photo", async (req,res) => {
  try {
    const { imageData, mimeType } = req.body || {};
    const key = process.env.GEMINI_API_KEY;
    if (!key) return res.status(503).json({error:"کلید سرویس تشخیص عکس هنوز روی سرور تنظیم نشده است."});
    if (!imageData || !mimeType) return res.status(400).json({error:"عکس دریافت نشد."});
    if (!["image/jpeg","image/png","image/webp"].includes(mimeType)) return res.status(415).json({error:"فرمت عکس باید JPG، PNG یا WEBP باشد."});
    if (typeof imageData !== "string" || imageData.length > 11_000_000) return res.status(413).json({error:"حجم عکس زیاد است؛ عکس کوچک‌تری انتخاب کن."});

    const prompt = `این تصویر، دفتر دست‌نویس اندازه‌گیری قطعات است. اعداد فارسی یا عربی را بخوان.
قواعد مهم:
- هر ردیف معمولاً به شکل عدد × عدد و گاهی × عدد سوم نوشته شده است.
- عددها بر حسب سانتی‌متر هستند؛ مثلاً ۳۱۰ یعنی ۳۱۰ سانتی‌متر (۳ متر و ۱۰ سانت).
- عدد سوم، در صورت وجود، تعداد قطعات است؛ اگر وجود ندارد تعداد را ۱ بگذار.
- فقط ردیف‌های اندازه‌گیری را بخوان؛ تاریخ، شماره روز، یادداشت حاشیه و اعداد چاپی دفتر را نادیده بگیر.
- دو ستون صفحه را جداگانه بخوان.
- عدد خط‌خورده یا ناخوانا را حدس نزن؛ مقدار null بگذار و در uncertain توضیح بده.
- هر ردیف را دقیقاً یک‌بار ثبت کن. ترتیب تصویر را حفظ کن.
خروجی فقط JSON معتبر با این ساختار باشد:
{"rows":[{"a":310,"b":59,"count":1,"confidence":0.95,"raw":"۳۱۰ × ۵۹","uncertain":""}],"notes":[]}
a و b عدد صحیح سانتی‌متر، count عدد صحیح. confidence بین ۰ و ۱.`;

    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL || "gemini-2.5-flash"}:generateContent?key=${key}`, {
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({
        contents:[{parts:[
          {text:prompt},
          {inline_data:{mime_type:mimeType,data:imageData}}
        ]}],
        generationConfig:{responseMimeType:"application/json",temperature:0.1}
      })
    });
    const data = await response.json();
    if (!response.ok) return res.status(502).json({error:data?.error?.message || "سرویس تشخیص تصویر پاسخ نداد."});
    const raw = data?.candidates?.[0]?.content?.parts?.map(p=>p.text||"").join("") || "";
    const parsed = JSON.parse(raw.replace(/^```json\s*|\s*```$/g,""));
    if (!Array.isArray(parsed.rows)) throw new Error("ساختار پاسخ تشخیص معتبر نیست.");
    parsed.rows = parsed.rows.map(r => ({
      a: Number.isFinite(Number(r.a)) && r.a !== null ? Math.round(Number(r.a)) : "",
      b: Number.isFinite(Number(r.b)) && r.b !== null ? Math.round(Number(r.b)) : "",
      count: Number.isFinite(Number(r.count)) && Number(r.count) > 0 ? Math.round(Number(r.count)) : 1,
      confidence: Math.max(0, Math.min(1, Number(r.confidence) || 0)),
      raw: String(r.raw || ""), uncertain: String(r.uncertain || "")
    }));
    res.json(parsed);
  } catch (e) {
    res.status(500).json({error:e.message || "خطا در خواندن عکس."});
  }
});

const port = process.env.PORT || 3000;
app.listen(port,()=>console.log(`Hesabdar Metraz running on ${port}`));