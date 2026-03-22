// ============================================================
// /api/openai.js — IA com Google Gemini (GRATUITO) + fallback local
// Sem OpenAI. Funciona 100% sem nenhuma API key via heurística.
// Pegar chave Gemini GRÁTIS: aistudio.google.com → Get API Key
// ============================================================

const cache = new Map();

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST")
    return res.status(405).json({ error: "Método não permitido" });

  try {
    const { prompt } = req.body;
    if (!prompt || typeof prompt !== "string" || prompt.trim().length < 2)
      return res.status(400).json({ error: "Prompt inválido." });

    const cleanPrompt = prompt.trim().toLowerCase();

    if (cache.has(cleanPrompt))
      return res.status(200).json({ result: cache.get(cleanPrompt), cached: true });

    let result = null;

    // Tenta Gemini se tiver key
    const GEMINI_KEY = process.env.GEMINI_API_KEY;
    if (GEMINI_KEY) result = await askGemini(cleanPrompt, GEMINI_KEY);

    // Fallback local sempre funciona
    if (!result) result = heuristicParse(cleanPrompt);

    cache.set(cleanPrompt, result);
    setTimeout(() => cache.delete(cleanPrompt), 600_000);

    return res.status(200).json({ result });
  } catch (error) {
    console.error("Erro IA:", error);
    const fallback = heuristicParse((req.body?.prompt || "").toLowerCase());
    return res.status(200).json({ result: fallback, fallback: true });
  }
}

async function askGemini(prompt, apiKey) {
  const instruction = `Você é o cérebro do MorillaFlix. Interprete o humor/gênero e responda APENAS no formato "Gênero1,Gênero2|Tipo" onde Tipo é Filme ou Série. Sem explicações. Gêneros: Ação, Aventura, Comédia, Drama, Romance, Terror, Thriller, Ficção científica, Mistério, Fantasia, Animação, Crime, Família. Máximo 3 gêneros. Exemplos: "triste"→"Drama,Romance|Filme", "terror"→"Terror,Thriller|Filme", "serie crime"→"Crime,Thriller|Série"`;

  const body = {
    contents: [{ parts: [{ text: `${instruction}\n\nEntrada: "${prompt}"` }] }],
    generationConfig: { temperature: 0.1, maxOutputTokens: 50 },
  };

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!r.ok) throw new Error(`Gemini HTTP ${r.status}`);
    const data = await r.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
    return /^[A-Za-zÀ-ÿ, ]+\|(Filme|Série)$/.test(text) ? text : null;
  } catch (e) {
    clearTimeout(timeout);
    console.warn("Gemini falhou:", e.message);
    return null;
  }
}

function heuristicParse(text) {
  const t = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const isSerie = ["serie", "show", "episodio", "temporada"].some(k => t.includes(k));
  const tipo = isSerie ? "Série" : "Filme";

  // Ordem importa: mais específico primeiro
  const rules = [
    // Humor / emoção
    { keys: ["comedia", "animado", "diversao", "divertido", "feliz", "alegre", "engracado", "rir"], genres: "Comédia,Aventura" },
    { keys: ["triste", "chorar", "melancolico", "deprimido", "saudade", "emocionar"], genres: "Drama,Romance" },
    { keys: ["romantico", "romance", "amor", "apaixonado", "namorada", "namoro", "casal", "beijo"], genres: "Romance,Drama" },
    { keys: ["medo", "terror", "horror", "assustar", "susto", "apavorado", "arrepiar"], genres: "Terror,Thriller" },
    { keys: ["entediado", "entediada", "tedio", "chato", "sem nada", "rotina"], genres: "Ação,Ficção científica,Aventura" },
    { keys: ["suspense", "misterio", "policial", "detetive", "investigacao", "crime"], genres: "Mistério,Crime,Thriller" },
    { keys: ["aventura", "explorar", "exploracao", "adrenalina", "epico"], genres: "Aventura,Fantasia,Ação" },
    // Gênero direto
    { keys: ["acao", "luta", "explosao", "heroi", "super-heroi"], genres: "Ação,Aventura" },
    { keys: ["ficcao", "futuro", "espaco", "alien", "robo", "cyber", "tecnologia"], genres: "Ficção científica,Ação" },
    { keys: ["fantasia", "magia", "magico", "dragao", "elfo"], genres: "Fantasia,Aventura" },
    { keys: ["animacao", "disney", "pixar", "cartoon", "desenho"], genres: "Animação,Aventura" },
    { keys: ["familia", "crianca", "filhos", "infantil", "kids"], genres: "Família,Animação" },
    { keys: ["thriller", "tenso", "tensao"], genres: "Thriller,Mistério" },
    { keys: ["drama"], genres: "Drama" },
    { keys: ["documentario", "real", "baseado em fatos"], genres: "Documentário,Drama" },
    { keys: ["guerra", "batalha", "historico", "medieval"], genres: "Drama,Ação" },
    { keys: ["mafia", "gangster", "bandido", "assassino"], genres: "Crime,Thriller,Ação" },
  ];

  for (const rule of rules) {
    if (rule.keys.some(k => t.includes(k))) return `${rule.genres}|${tipo}`;
  }

  return `Ação,Drama|${tipo}`;
}
