// AkıllıPark - Park Asistanı (Netlify Function, Google Gemini sürümü)
// Tarayıcıdan gelen soruyu ve park yeri durumunu alır, Google Gemini API'sine iletir.
// API anahtarı KODDA DEĞİL, Netlify'ın "Environment variables" bölümünde (GEMINI_API_KEY) saklanır.

const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};

const yanit = (govde, durum = 200) =>
  new Response(JSON.stringify(govde), { status: durum, headers: CORS });

// Gelen metni temizler ve uzunluğunu sınırlar
const temiz = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

export default async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return yanit({ hata: "Sadece POST desteklenir." }, 405);

  const anahtar = process.env.GEMINI_API_KEY;
  if (!anahtar) return yanit({ hata: "Sunucuda GEMINI_API_KEY tanımlı değil." }, 500);

  let g;
  try {
    const metin = await req.text();
    if (metin.length > 20000) return yanit({ hata: "İstek çok büyük." }, 413);
    g = JSON.parse(metin);
  } catch {
    return yanit({ hata: "Geçersiz istek." }, 400);
  }

  const mesaj = temiz(g.mesaj, 300);
  if (!mesaj) return yanit({ hata: "Mesaj boş." }, 400);

  // Park yeri verisi (plaka gönderilmez, gizlilik için)
  const yerler = (Array.isArray(g.yerler) ? g.yerler : []).slice(0, 100).map((y) => ({
    kod: temiz(y?.kod, 12), durum: temiz(y?.durum, 40), tur: temiz(y?.tur, 20),
    bolge: temiz(y?.bolge, 20), ucret: Number(y?.ucret) || 0, konum: temiz(y?.konum, 40),
  })).filter((y) => y.kod);

  const liste = yerler.length
    ? yerler.map((y) => `- ${y.kod} | ${y.durum} | ${y.tur} | ${y.bolge} | ${y.ucret} TL/saat | ${y.konum}`).join("\n")
    : "(Park yeri verisi yok)";

  const sistem =
    "Sen AkıllıPark otopark sisteminin Türkçe konuşan park asistanısın. " +
    "Sadece otopark, park yerleri, doluluk ve ücretle ilgili sorulara kısa ve net cevap ver (en fazla 4 cümle). " +
    "Yalnızca aşağıdaki güncel veriye dayan, veride olmayan bilgiyi uydurma. " +
    "Boş yer önerirken 'Boş' durumundaki yerleri kullan. Alakasız konularda nazikçe sadece otopark konusunda yardım edebileceğini söyle.\n\n" +
    "Güncel park yerleri (kod | durum | tür | bölge | ücret | konum):\n" + liste;

  const gecmis = (Array.isArray(g.gecmis) ? g.gecmis : []).slice(-6).map((h) => ({
    role: h?.rol === "model" ? "model" : "user",
    parts: [{ text: temiz(h?.metin, 500) }],
  })).filter((h) => h.parts[0].text);
  while (gecmis.length && gecmis[0].role !== "user") gecmis.shift();

  const icerik = [...gecmis, { role: "user", parts: [{ text: mesaj }] }];

  // Gemini geçici olarak yoğunsa (503 gibi) kısa aralıkla tekrar dener.
  // Netlify fonksiyon süresi kısa olduğu için toplam süre ~9 sn ile sınırlı.
  const YEDEK = process.env.GEMINI_FALLBACK_MODEL || MODEL;
  const baslangic = Date.now();
  let sonKod = 0;

  for (let deneme = 0; deneme < 3; deneme++) {
    const kalan = 9000 - (Date.now() - baslangic);
    if (kalan < 1500) break;
    const model = deneme === 0 ? MODEL : YEDEK;
    try {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": anahtar },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: sistem }] },
            contents: icerik,
            generationConfig: { temperature: 0.4, maxOutputTokens: 1000 },
          }),
          signal: AbortSignal.timeout(Math.min(kalan, 6000)),
        }
      );
      if (r.ok) {
        const veri = await r.json();
        const cevap = (veri?.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
        if (!cevap) return yanit({ hata: "Asistan boş cevap döndürdü, soruyu değiştirip tekrar dene." }, 502);
        return yanit({ cevap });
      }
      sonKod = r.status;
      if (r.status === 429) return yanit({ hata: "Asistan şu an yoğun, biraz sonra tekrar dene." }, 429);
      if (![500, 502, 503, 504].includes(r.status)) {
        console.error("Gemini hata:", r.status, (await r.text()).slice(0, 300));
        return yanit({ hata: "Yapay zekâ servisi cevap vermedi (kod " + r.status + ")." }, 502);
      }
      console.error("Gemini geçici hata:", r.status, "deneme", deneme + 1);
    } catch (e) {
      sonKod = 0;
      console.error("Asistan hata:", e?.message, "deneme", deneme + 1);
    }
    await new Promise((res) => setTimeout(res, 700));
  }

  return yanit(
    { hata: sonKod
        ? `Yapay zekâ servisi şu an yoğun (kod ${sonKod}). Birkaç saniye sonra tekrar dene.`
        : "Yapay zekâ servisine ulaşılamadı, tekrar dene." },
    502
  );
};
