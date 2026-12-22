import { ArrowRight, ImageUp, LoaderCircle } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { Segmented } from "./Segmented";

export type Request = { kind: "url"; url: string } | { kind: "shot"; file: File } | { kind: "code"; html: string; css: string };

interface Props {
  busy: string | null;
  error: string | null;
  onAnalyze: (request: Request) => void;
  onSample: (name: "landing" | "plain") => void;
}

export function InputPanel({ busy, error, onAnalyze, onSample }: Props) {
  const [kind, setKind] = useState<Request["kind"]>("url");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [thumb, setThumb] = useState<string | null>(null);
  const [html, setHtml] = useState("");
  const [css, setCss] = useState("");
  const [over, setOver] = useState(false);
  const ready = kind === "url" ? url.trim() : kind === "shot" ? file : html.trim() || css.trim();

  useEffect(() => {
    if (!file) return setThumb(null);
    const next = URL.createObjectURL(file);
    setThumb(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);

  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const image = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (!image) return;
      setKind("shot");
      setFile(image);
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (kind === "url") onAnalyze({ kind, url });
    else if (kind === "shot" && file) onAnalyze({ kind, file });
    else if (kind === "code") onAnalyze({ kind, html, css });
  };

  return (
    <form onSubmit={submit}>
      <Segmented label="What to audit" value={kind} onChange={setKind} options={[["url", "Address"], ["shot", "Screenshot"], ["code", "Code"]]} />

      <div className="mt-4">
        {kind === "url" && (
          <label className="block">
            <span className="text-sm font-medium">Website address</span>
            <input value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" autoComplete="url" spellCheck={false} placeholder="example.com" className="field mt-2 h-11" />
          </label>
        )}
        {kind === "shot" && (
          <label
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); setFile(e.dataTransfer.files[0] ?? null); }}
            className={`flex min-h-44 flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-4 text-center transition-colors has-focus-visible:outline-2 ${over ? "border-ink bg-raised" : "border-ink-3 bg-sheet hover:bg-raised"}`}
          >
            <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="sr-only" />
            {thumb ? <img src={thumb} alt="" className="max-h-32 rounded-md border border-line" /> : <ImageUp size={18} strokeWidth={1.5} className="text-ink-3" aria-hidden="true" />}
            <span className="font-medium">{file ? file.name || "Pasted image" : "Choose, drop or paste a screenshot"}</span>
            <span className="text-sm text-ink-3">{file ? "Choose another to replace it" : "It is read in your browser and never uploaded"}</span>
          </label>
        )}
        {kind === "code" && (
          <div className="grid gap-4">
            <label className="block">
              <span className="text-sm font-medium">HTML</span>
              <textarea value={html} onChange={(e) => setHtml(e.target.value)} spellCheck={false} rows={8} placeholder="A full page or a fragment. Tailwind classes work too" className="field mt-2 py-2 font-mono text-[13px] leading-5" />
            </label>
            <label className="block">
              <span className="text-sm font-medium">CSS <span className="font-normal text-ink-3">optional</span></span>
              <textarea value={css} onChange={(e) => setCss(e.target.value)} spellCheck={false} rows={4} className="field mt-2 py-2 font-mono text-[13px] leading-5" />
            </label>
          </div>
        )}
      </div>

      {error && <p role="alert" className="mt-3 text-sm text-pencil">{error}</p>}

      <button type="submit" disabled={!ready || !!busy} className="button button-primary mt-4 h-11 w-full px-5 sm:w-auto">
        {busy ? <LoaderCircle size={18} strokeWidth={1.5} className="animate-spin" aria-hidden="true" /> : null}
        <span aria-live="polite">{busy ?? "Analyze"}</span>
        {busy ? null : <ArrowRight size={18} strokeWidth={1.5} aria-hidden="true" />}
      </button>

      <p className="mt-6 text-sm text-ink-2">
        No page at hand? Try a{" "}
        <button type="button" disabled={!!busy} onClick={() => onSample("landing")} className="font-medium text-ink underline decoration-ink-3 underline-offset-4 hover:decoration-ink">Tailwind landing page</button>{" "}
        or a{" "}
        <button type="button" disabled={!!busy} onClick={() => onSample("plain")} className="font-medium text-ink underline decoration-ink-3 underline-offset-4 hover:decoration-ink">plain CSS one</button>
      </p>
    </form>
  );
}
