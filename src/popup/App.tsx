import { useCallback, useEffect, useState } from "react";

type DisplayMode = "inline" | "replace";

const STORAGE_KEYS = {
  mode: "displayMode",
  targetLang: "targetLang",
  model: "geminiModel",
} as const;

export function App() {
  const [mode, setMode] = useState<DisplayMode>("inline");
  const [targetLang, setTargetLang] = useState("English");
  const [model, setModel] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    chrome.storage.local.get(
      [STORAGE_KEYS.mode, STORAGE_KEYS.targetLang, STORAGE_KEYS.model],
      (r) => {
        if (r[STORAGE_KEYS.mode] === "replace" || r[STORAGE_KEYS.mode] === "inline")
          setMode(r[STORAGE_KEYS.mode]);
        if (typeof r[STORAGE_KEYS.targetLang] === "string")
          setTargetLang(r[STORAGE_KEYS.targetLang]);
        if (typeof r[STORAGE_KEYS.model] === "string") setModel(r[STORAGE_KEYS.model]);
      },
    );
  }, []);

  const persist = useCallback(() => {
    chrome.storage.local.set({
      [STORAGE_KEYS.mode]: mode,
      [STORAGE_KEYS.targetLang]: targetLang.trim() || "English",
      [STORAGE_KEYS.model]: model.trim(),
    });
  }, [mode, targetLang, model]);

  const sendToActiveTab = async (message: object) => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("No active tab.");
    return chrome.tabs.sendMessage(tab.id, message);
  };

  const onTranslate = async () => {
    persist();
    setBusy(true);
    setStatus(null);
    try {
      const res = await sendToActiveTab({
        type: "TRANSLATIO_RUN",
        mode,
        targetLang: targetLang.trim() || "English",
      });
      if (res?.ok) {
        const n = res.sentenceCount ?? 0;
        const est =
          typeof res.estimatedUsd === "number" && n > 0
            ? ` ~$${res.estimatedUsd.toFixed(4)} est.`
            : "";
        setStatus(`Done — ${n} sentence(s).${est}`);
      }
      else setStatus(res?.error ?? "Translation failed.");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes("Could not establish connection"))
        setStatus("Reload this page, then try again (content script not loaded).");
      else setStatus(msg);
    } finally {
      setBusy(false);
    }
  };

  const onRestore = async () => {
    setBusy(true);
    setStatus(null);
    try {
      await sendToActiveTab({ type: "TRANSLATIO_RESTORE" });
      setStatus("Restored original page.");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setStatus(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-[340px] space-y-4 bg-slate-950 p-4 text-slate-100">
      <header>
        <h1 className="text-lg font-semibold tracking-tight text-white">Translatio</h1>
        <p className="mt-1 text-xs text-slate-400">
          Gemini translates the visible page. API key comes from{" "}
          <code className="text-slate-300">VITE_GEMINI_API_KEY</code> at build time.
        </p>
      </header>

      <div>
        <p className="text-xs font-medium text-slate-300">Display mode</p>
        <div className="mt-2 space-y-2">
          <label className="flex cursor-pointer items-start gap-2 text-sm">
            <input
              type="radio"
              name="mode"
              checked={mode === "inline"}
              onChange={() => {
                setMode("inline");
                chrome.storage.local.set({ [STORAGE_KEYS.mode]: "inline" });
              }}
              className="mt-1"
            />
            <span>
              <span className="font-medium text-white">Below each sentence</span>
              <span className="block text-xs text-slate-400">
                Inserts a line under every sentence (original stays).
              </span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-2 text-sm">
            <input
              type="radio"
              name="mode"
              checked={mode === "replace"}
              onChange={() => {
                setMode("replace");
                chrome.storage.local.set({ [STORAGE_KEYS.mode]: "replace" });
              }}
              className="mt-1"
            />
            <span>
              <span className="font-medium text-white">Replace on page</span>
              <span className="block text-xs text-slate-400">
                Swaps visible text to your target language (English by default).
              </span>
            </span>
          </label>
        </div>
      </div>

      <label className="block text-xs font-medium text-slate-300">
        Target language
        <input
          type="text"
          value={targetLang}
          onChange={(e) => setTargetLang(e.target.value)}
          onBlur={persist}
          placeholder="English"
          className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none ring-sky-500/40 focus:ring-2"
        />
      </label>

      <label className="block text-xs font-medium text-slate-300">
        Gemini model ID (optional)
        <input
          type="text"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          onBlur={persist}
          placeholder="Default: gemini-2.5-flash"
          className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none ring-sky-500/40 focus:ring-2"
        />
        <span className="mt-1 block text-[11px] text-slate-500">
          Use e.g. gemini-1.5-flash if 2.5 is not enabled on your key.
        </span>
      </label>

      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onTranslate}
          className="flex-1 rounded-lg bg-sky-600 px-3 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50"
        >
          {busy ? "Working…" : "Translate page"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onRestore}
          className="rounded-lg border border-slate-600 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-50"
        >
          Restore
        </button>
      </div>

      {status && (
        <p className="text-xs text-slate-300" role="status">
          {status}
        </p>
      )}
    </div>
  );
}
