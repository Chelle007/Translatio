/** Flash model; override via storage key `geminiModel` if needed. */
const DEFAULT_MODEL = "gemini-2.5-flash";

function geminiApiKeyFromEnv(): string {
  const v = import.meta.env.VITE_GEMINI_API_KEY;
  return typeof v === "string" ? v.trim() : "";
}

type TranslateBatchMessage = {
  type: "TRANSLATIO_BATCH";
  sentences: string[];
  targetLang: string;
};

function parseJsonArray(text: string): string[] {
  const trimmed = text.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "");
  const parsed = JSON.parse(unfenced) as unknown;
  if (!Array.isArray(parsed) || !parsed.every((x) => typeof x === "string")) {
    throw new Error("Model did not return a JSON string array.");
  }
  return parsed;
}

type TokenUsage = {
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
};

function usageFromResponse(data: {
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
}): TokenUsage {
  const um = data.usageMetadata;
  const prompt = um?.promptTokenCount ?? 0;
  const output = um?.candidatesTokenCount ?? 0;
  const total = um?.totalTokenCount ?? prompt + output;
  return { promptTokens: prompt, outputTokens: output, totalTokens: total };
}

async function translateWithGemini(
  sentences: string[],
  targetLang: string,
  apiKey: string,
  model: string,
): Promise<{ translations: string[]; usage: TokenUsage }> {
  if (sentences.length === 0) {
    return {
      translations: [],
      usage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
    };
  }

  const body = {
    contents: [
      {
        parts: [
          {
            text: `You translate web page sentences. Target language: ${targetLang}.

Rules:
- Return ONLY a JSON array of strings.
- Same length and order as the input array.
- Each item is the translation of the input item at that index.
- Preserve names, links, and code-like tokens when obvious.

Input array (JSON): ${JSON.stringify(sentences)}`,
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: "application/json",
    },
  };

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const data = (await res.json()) as {
    error?: { message?: string };
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
      totalTokenCount?: number;
    };
  };

  if (!res.ok) {
    throw new Error(data.error?.message ?? `HTTP ${res.status}`);
  }

  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Empty response from Gemini.");

  const out = parseJsonArray(text);
  if (out.length !== sentences.length) {
    throw new Error(
      `Expected ${sentences.length} translations, got ${out.length}.`,
    );
  }
  return { translations: out, usage: usageFromResponse(data) };
}

chrome.runtime.onMessage.addListener(
  (message: TranslateBatchMessage, _sender, sendResponse) => {
    if (message.type !== "TRANSLATIO_BATCH") return;

    (async () => {
      const key = geminiApiKeyFromEnv();
      const { geminiModel } = await chrome.storage.local.get(["geminiModel"]);
      const model =
        typeof geminiModel === "string" && geminiModel.trim()
          ? geminiModel.trim()
          : DEFAULT_MODEL;
      if (!key) {
        sendResponse({
          ok: false,
          error:
            "Missing VITE_GEMINI_API_KEY. Add it to .env, run npm run build, reload the extension.",
        });
        return;
      }
      try {
        const { translations, usage } = await translateWithGemini(
          message.sentences,
          message.targetLang,
          key,
          model,
        );
        sendResponse({ ok: true, translations, usage });
      } catch (e) {
        const err = e instanceof Error ? e.message : String(e);
        sendResponse({ ok: false, error: err });
      }
    })();

    return true;
  },
);
