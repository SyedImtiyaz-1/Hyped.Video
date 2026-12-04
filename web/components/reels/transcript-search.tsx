"use client";

import { ChevronDown, ChevronUp, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { bare } from "@launchreel/core/words";

/** A spoken word as the search reads it: its text, when it starts (the recording's clock), and whether it's cut out. */
export type SearchWord = { text: string; start: number; cut: boolean };

/**
 * ⌘F / Ctrl+F: find what was said (as Cardboard's search by the moment), a word or a phrase, and jump to it. Enter
 * goes to the next one, Shift+Enter the one before, Esc closes. Words cut out are found too, marked "cut".
 */
export function TranscriptSearch({ words, onJump, onClose, at }: { words: readonly SearchWord[]; onJump: (start: number) => void; onClose: () => void; at: (start: number) => string }) {
  const [query, setQuery] = useState("");
  const [current, setCurrent] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  // Each place the words of the query are said in a row (punctuation and case don't count; the last word may be partly typed).
  const hits = useMemo(() => {
    const parts = query.split(/\s+/).map(bare).filter(Boolean);
    if (!parts.length) return [];
    const said = words.map((w) => bare(w.text));
    const out: { index: number; length: number }[] = [];
    for (let i = 0; i + parts.length <= said.length && out.length < 200; i++) {
      const ok = parts.every((p, k) => (k === parts.length - 1 ? said[i + k].startsWith(p) : said[i + k] === p));
      if (ok) out.push({ index: i, length: parts.length });
    }
    return out;
  }, [query, words]);
  // The first Enter goes to the first place; then on to the next.
  const jumped = useRef(false);
  useEffect(() => {
    setCurrent(0);
    jumped.current = false;
  }, [query]);

  const go = (to: number) => {
    if (!hits.length) return;
    jumped.current = true;
    const next = (to + hits.length) % hits.length;
    setCurrent(next);
    onJump(words[hits[next].index].start);
  };
  const snippet = (index: number, length: number) => {
    const from = Math.max(0, index - 3);
    const to = Math.min(words.length, index + length + 4);
    return (
      <>
        {from > 0 && "… "}
        {words.slice(from, index).map((w) => w.text).join(" ")} <mark className="rounded bg-brand/30 px-0.5 text-gray-1000">{words.slice(index, index + length).map((w) => w.text).join(" ")}</mark> {words.slice(index + length, to).map((w) => w.text).join(" ")}
        {to < words.length && " …"}
      </>
    );
  };

  return (
    <div role="search" className="w-[min(420px,calc(100vw-2rem))] rounded-xl border border-editor-line bg-editor-panel shadow-2xl">
      <div className="flex items-center gap-2 px-3 py-2">
        <Search className="size-4 shrink-0 text-gray-900" />
        <input
          ref={input}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              go(e.shiftKey ? current - 1 : jumped.current ? current + 1 : current);
              jumped.current = true;
            } else if (e.key === "Escape") {
              e.preventDefault();
              onClose();
            }
          }}
          placeholder="Find what was said"
          aria-label="Find what was said"
          className="min-w-0 flex-1 bg-transparent text-sm text-gray-1000 outline-none placeholder:text-gray-900"
        />
        <span className="shrink-0 text-[11px] tabular-nums text-gray-900">{query.trim() ? (hits.length ? `${current + 1} of ${hits.length}` : "None") : ""}</span>
        <button type="button" onClick={() => go(current - 1)} disabled={!hits.length} aria-label="Previous" className="flex size-6 items-center justify-center rounded text-gray-900 hover:bg-gray-alpha-200 disabled:opacity-40">
          <ChevronUp className="size-3.5" />
        </button>
        <button type="button" onClick={() => go(current + 1)} disabled={!hits.length} aria-label="Next" className="flex size-6 items-center justify-center rounded text-gray-900 hover:bg-gray-alpha-200 disabled:opacity-40">
          <ChevronDown className="size-3.5" />
        </button>
        <button type="button" onClick={onClose} aria-label="Close" className="flex size-6 items-center justify-center rounded text-gray-900 hover:bg-gray-alpha-200">
          <X className="size-3.5" />
        </button>
      </div>
      {hits.length > 0 && (
        <ul className="max-h-60 overflow-y-auto border-t border-editor-line py-1">
          {hits.slice(0, 50).map((h, i) => (
            <li key={h.index}>
              <button type="button" onClick={() => (setCurrent(i), onJump(words[h.index].start))} className={`flex w-full items-baseline gap-2 px-3 py-1.5 text-left text-xs ${i === current ? "bg-gray-alpha-200" : "hover:bg-gray-alpha-100"}`}>
                <span className="w-10 shrink-0 tabular-nums text-gray-900">{at(words[h.index].start)}</span>
                <span className="min-w-0 flex-1 truncate text-gray-1000">{snippet(h.index, h.length)}</span>
                {words[h.index].cut && <span className="shrink-0 text-[10px] text-red-900">cut</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
