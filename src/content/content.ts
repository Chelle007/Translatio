import "./injected.css";

const LEAF_SELECTOR =
  "p, li, h1, h2, h3, h4, h5, h6, td, th, blockquote, figcaption";

const SKIP_ANCESTOR =
  "pre, code, script, style, noscript, textarea, [data-translatio-skip]";

/** Gemini 2.5 Flash list pricing (USD / 1M tokens) — see https://ai.google.dev/pricing */
const USD_PER_M_INPUT = 0.3;
const USD_PER_M_OUTPUT = 2.5;

type DisplayMode = "inline" | "replace";

type BatchUsage = {
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
};

function estimateUsd(inputTok: number, outputTok: number): number {
  return (inputTok / 1_000_000) * USD_PER_M_INPUT + (outputTok / 1_000_000) * USD_PER_M_OUTPUT;
}

const originals = new Map<HTMLElement, string>();

function isLeafTextContainer(el: Element): boolean {
  if (!el.matches(LEAF_SELECTOR)) return false;
  const nested = el.querySelector(LEAF_SELECTOR);
  return nested === null;
}

function shouldSkipElement(el: Element): boolean {
  if (el.closest(SKIP_ANCESTOR)) return true;
  if (el.closest("[data-translatio]")) return true;
  return false;
}

function segmentSentences(text: string, locale: string): string[] {
  const t = text.trim();
  if (!t) return [];

  try {
    const seg = new Intl.Segmenter(locale || "en", { granularity: "sentence" });
    const parts: string[] = [];
    for (const s of seg.segment(t)) {
      const p = (s as { segment: string }).segment.trim();
      if (p) parts.push(p);
    }
    if (parts.length > 0) return parts;
  } catch {
    /* fallback below */
  }

  const rough = t.split(/(?<=[.!?…])\s+/).map((s) => s.trim()).filter(Boolean);
  return rough.length ? rough : [t];
}

function collectLeafElements(root: Document | HTMLElement = document.body) {
  const out: HTMLElement[] = [];
  if (!root) return out;
  root.querySelectorAll(LEAF_SELECTOR).forEach((el) => {
    if (!(el instanceof HTMLElement)) return;
    if (!isLeafTextContainer(el)) return;
    if (shouldSkipElement(el)) return;
    const text = (el.innerText ?? el.textContent ?? "").trim();
    if (text.length < 2) return;
    out.push(el);
  });
  return out;
}

async function translateBatches(
  uniqueList: string[],
  targetLang: string,
): Promise<{ map: Map<string, string>; usage: BatchUsage; batchCount: number }> {
  const map = new Map<string, string>();
  const chunkSize = 24;
  let promptTokens = 0;
  let outputTokens = 0;
  let totalTokens = 0;
  let batchCount = 0;
  for (let i = 0; i < uniqueList.length; i += chunkSize) {
    const chunk = uniqueList.slice(i, i + chunkSize);
    const res = await chrome.runtime.sendMessage({
      type: "TRANSLATIO_BATCH",
      sentences: chunk,
      targetLang,
    });
    if (!res?.ok) throw new Error(res?.error ?? "Translation request failed.");
    chunk.forEach((s, j) => map.set(s, res.translations[j]));
    batchCount += 1;
    const u = res.usage as BatchUsage | undefined;
    if (u) {
      promptTokens += u.promptTokens ?? 0;
      outputTokens += u.outputTokens ?? 0;
      totalTokens += u.totalTokens ?? (u.promptTokens ?? 0) + (u.outputTokens ?? 0);
    }
  }
  return {
    map,
    usage: { promptTokens, outputTokens, totalTokens },
    batchCount,
  };
}

function rememberOriginal(el: HTMLElement) {
  if (!originals.has(el)) originals.set(el, el.innerHTML);
}

function applyToElement(
  el: HTMLElement,
  sentences: string[],
  translations: Map<string, string>,
  mode: DisplayMode,
) {
  rememberOriginal(el);
  const frag = document.createDocumentFragment();

  sentences.forEach((sentence, idx) => {
    const tr = translations.get(sentence) ?? sentence;
    if (mode === "inline") {
      const orig = document.createElement("span");
      orig.setAttribute("data-st-sentence", "");
      orig.textContent = sentence;
      frag.appendChild(orig);

      const line = document.createElement("span");
      line.className = "translatio-line";
      line.setAttribute("data-translatio-ui", "");
      line.textContent = tr;
      frag.appendChild(line);
    } else {
      const span = document.createElement("span");
      span.setAttribute("data-st-sentence", "");
      span.setAttribute("data-st-replaced", "");
      span.textContent = tr;
      frag.appendChild(span);
      if (idx < sentences.length - 1) frag.appendChild(document.createTextNode(" "));
    }
  });

  el.replaceChildren(frag);
  el.dataset.translatio = "1";
}

async function runTranslate(mode: DisplayMode, targetLang: string) {
  restore();
  const locale = document.documentElement.lang || navigator.language || "en";
  const elements = collectLeafElements();
  const unique = new Set<string>();
  for (const el of elements) {
    const raw = (el.innerText ?? el.textContent ?? "").trim();
    const sentences = segmentSentences(raw, locale);
    for (const s of sentences) unique.add(s);
  }

  const uniqueList = [...unique];
  if (uniqueList.length === 0) {
    return { ok: true as const, sentenceCount: 0 };
  }

  const { map: translations, usage, batchCount } = await translateBatches(
    uniqueList,
    targetLang,
  );

  const estimatedUsd = estimateUsd(usage.promptTokens, usage.outputTokens);
  if (batchCount > 0 && usage.promptTokens === 0 && usage.outputTokens === 0) {
    console.warn(
      "[Translatio] API did not return token counts; USD estimate may be wrong.",
    );
  }
  console.info("[Translatio] run cost (est., Gemini 2.5 Flash rates)", {
    estimatedUsd,
    promptTokens: usage.promptTokens,
    outputTokens: usage.outputTokens,
    totalTokens: usage.totalTokens,
    batches: batchCount,
    sentences: uniqueList.length,
  });

  for (const el of elements) {
    if (el.hasAttribute("data-translatio")) continue;
    const raw = (el.innerText ?? el.textContent ?? "").trim();
    const sentences = segmentSentences(raw, locale);
    if (sentences.length === 0) continue;

    applyToElement(el, sentences, translations, mode);
  }

  return {
    ok: true as const,
    sentenceCount: uniqueList.length,
    estimatedUsd,
    promptTokens: usage.promptTokens,
    outputTokens: usage.outputTokens,
    totalTokens: usage.totalTokens,
    batchCount,
  };
}

function restore() {
  document.querySelectorAll<HTMLElement>("[data-translatio]").forEach((el) => {
    const prev = originals.get(el);
    if (prev !== undefined) el.innerHTML = prev;
    delete el.dataset.translatio;
    originals.delete(el);
  });
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "TRANSLATIO_RUN") {
    const mode: DisplayMode =
      msg.mode === "replace" ? "replace" : "inline";
    const targetLang =
      typeof msg.targetLang === "string" && msg.targetLang.trim()
        ? msg.targetLang.trim()
        : "English";

    runTranslate(mode, targetLang)
      .then((r) => sendResponse(r))
      .catch((e) =>
        sendResponse({
          ok: false,
          error: e instanceof Error ? e.message : String(e),
        }),
      );
    return true;
  }

  if (msg?.type === "TRANSLATIO_RESTORE") {
    restore();
    sendResponse({ ok: true });
    return;
  }
});
