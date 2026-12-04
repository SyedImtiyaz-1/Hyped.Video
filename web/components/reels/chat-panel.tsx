"use client";
import { CHAT_WORDS, type ChatLang } from "./chat-lang";
import { ArrowUp, Check, ChevronRight, Clapperboard, Copy, History, ImagePlus, ListChecks, LoaderCircle, Mic, Square, Undo2, X } from "lucide-react";
import { useDictation } from "./dictation";
import { referenceImage } from "./reference-image";
import { CHAT_FRAMES } from "@launchreel/core/reel-chat";
import { creditsFor } from "@launchreel/core/pricing";
import type { VideoAsk } from "@launchreel/core/project-chat";
import type { AgentPlan } from "@launchreel/core/reel-agent";
import { templateById } from "@launchreel/core/templates";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { cn } from "@/lib/cn";

/**
 * One step of the assistant's work on an answer: what it did, and its details. `status`, while it works: done (the
 * default), the one under way, or one still to come.
 */
export type WorkStep = { title: string; items?: string[]; status?: "done" | "active" | "pending" };
/**
 * A message: what the customer asked, or the assistant's answer with what it changed (`step`: the editor's id for it)
 * and how it got there (`work`: how long it took and its steps, behind "Worked for 4s", as Cardboard's chat shows it).
 */
export type ChatMessage = {
  from: "you" | "ai";
  text: string;
  changes?: string[];
  step?: number;
  failed?: boolean;
  /** Your message: the video as it was when you sent it, for "Restore to here" (the editor's draft; a checkpoint). */
  checkpoint?: unknown;
  /** Your message: the pictures you attached to it (small JPEG data URLs). */
  images?: string[];
  work?: { ms: number; steps: WorkStep[] };
  lang?: ChatLang;
  /** The agent's plan, for the creator to approve (Taibanaz, 3 Dec 2026): open until approved or cancelled. */
  plan?: { plan: AgentPlan; state: "open" | "approved" | "cancelled"; request: string };
  /** The agent's question: short answers to pick, each sent as the next message. */
  options?: string[];
  /**
   * A video Ask AI proposes in the empty editor (Taibanaz, 3 Dec 2026): open until Make it or Cancel, then how the
   * making goes (`local`: made on this computer in Docker, local development; `step` and `seconds` while it runs).
   */
  video?: VideoCard;
};

export type VideoCard = { ask: VideoAsk; state: "open" | "starting" | "making" | "made" | "failed" | "cancelled"; local?: boolean; step?: string; seconds?: number; error?: string };

/** How long the assistant worked: "4s", "1m 12s". */
export function workTime(ms: number) {
  const s = Math.max(1, Math.round(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

/** A quote of what was asked, for a work step: one line, at most 80 characters. */
export const quoted = (text: string) => `“${text.length > 80 ? `${text.slice(0, 79)}…` : text}”`;

// The box grows with what's typed, up to this many lines, then scrolls.
const MAX_LINES = 6;

/**
 * Editing by typing: what the customer asks, and what the assistant changed, a short list under each answer with Undo
 * this (it takes back that answer alone; `canUndo` says whether there's anything left to take back). Nothing is saved
 * until export. Blank until the first message, the box too, as Cardboard's chat (Taibanaz, 3 Nov). `draft`: a request
 * typed in beforehand, waiting to be sent. `context`: what the assistant will look at (the playhead, what's selected),
 * shown over the box. `fill`: as tall as its column, the messages taking the room. `live`: while it works, its steps as
 * they happen (done, under way, to come), as Claude's and Cardboard's chats show them.
 */
export function ChatPanel({
  messages,
  busy,
  live,
  onSend,
  onUndo,
  canUndo,
  draft,
  context,
  inputRef,
  fill,
  onApprove,
  onCancelPlan,
  footer,
  onMakeVideo,
  onCancelVideo,
  onStop,
  queued,
  onUnqueue,
  onRestore,
  canRestore,
  attach,
}: {
  messages: ChatMessage[];
  busy: boolean;
  live?: WorkStep[] | null;
  /** A message, with the reference pictures attached to it (when `attach` is on). */
  onSend: (text: string, images: string[]) => void;
  onUndo: (message: ChatMessage) => void;
  canUndo: (message: ChatMessage) => boolean;
  draft?: string;
  context?: string;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
  fill?: boolean;
  /** A plan approved, with the steps kept (their indexes). */
  onApprove?: (message: ChatMessage, steps: number[]) => void;
  onCancelPlan?: (message: ChatMessage) => void;
  /** Under the box: the agent's settings (its model, small edits). */
  footer?: React.ReactNode;
  /** A proposed video: Make it, or Cancel. */
  onMakeVideo?: (message: ChatMessage) => void;
  onCancelVideo?: (message: ChatMessage) => void;
  /**
   * As Cardboard's chat: Stop while it works (the send button turns into it when the box is empty), and messages typed
   * while it works wait in `queued` (shown over the box, each removable) and go one by one once it's free.
   */
  onStop?: () => void;
  queued?: string[];
  onUnqueue?: (index: number) => void;
  /** Checkpoints: the video back to how it was when this message was sent (shown when it's different now). */
  onRestore?: (message: ChatMessage) => void;
  canRestore?: (message: ChatMessage) => boolean;
  /** Reference pictures can be attached to a message (a button, a paste or a drop), CHAT_FRAMES.references at most. */
  attach?: boolean;
}) {
  const [text, setText] = useState(draft ?? "");
  const list = useRef<HTMLDivElement>(null);
  const own = useRef<HTMLTextAreaElement>(null);
  const box = inputRef ?? own;
  // Newest at the bottom, in view (scrollTo returns a promise in newer browsers: an effect must return nothing).
  useEffect(() => {
    void list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, busy, live?.length]);
  // The box's height follows its text.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const line = parseFloat(getComputedStyle(el).lineHeight) || 20;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, line * MAX_LINES + 8)}px`;
  }, [text, box]);
  // Its own words (Worked for, Undo this) in the language of the message they answer; while it works, the last asked.
  const asked = [...messages].reverse().find((m) => m.from === "you")?.lang ?? "en";
  const words = CHAT_WORDS[asked];
  // While it works, a message waits in the queue when there's one (the editor's); otherwise it can't be sent yet.
  const send = (value: string) => {
    const clean = value.trim();
    if (!clean || (busy && !queued)) return;
    onSend(clean, images);
    setText("");
    setImages([]);
  };
  // Pictures to match, attached to the next message.
  const [images, setImages] = useState<string[]>([]);
  const picker = useRef<HTMLInputElement>(null);
  const addImages = async (files: Iterable<Blob>) => {
    const room = CHAT_FRAMES.references - images.length;
    const picked = [...files].filter((f) => f.type.startsWith("image/")).slice(0, Math.max(0, room));
    if (!picked.length) return false;
    const made = (await Promise.all(picked.map(referenceImage))).filter((u): u is string => Boolean(u));
    if (made.length < picked.length) setMicError(words.badImage);
    if (made.length) setImages((i) => [...i, ...made].slice(0, CHAT_FRAMES.references));
    return true;
  };
  // Spoken words go into the box after what's typed, for her to read and send.
  const [micError, setMicError] = useState<string | null>(null);
  const mic = useDictation(
    (said) => {
      setMicError(null);
      setText((t) => `${t.trim() ? `${t.trimEnd()} ` : ""}${said}`.slice(0, 1000));
      box.current?.focus();
    },
    (message) => setMicError(message === "mic" ? words.micBlocked : message),
  );
  const stopping = busy && Boolean(onStop) && !text.trim();
  return (
    <div className={cn("flex flex-col gap-3", fill && "h-full")}>
      {/* As Cardboard's chat: no box around it; your messages in a grey bubble on the right, its answers as plain text. */}
      <div ref={list} className={cn("min-h-[140px] space-y-4 overflow-y-auto px-1 py-1", fill ? "max-h-[420px] flex-1 lg:max-h-none" : "max-h-[420px]")} aria-live="polite">
        {messages.map((m, i) => (
          <div key={i} className={cn("group flex flex-col", m.from === "you" ? "items-end" : "items-start")}>
            {m.from === "ai" && m.work && <Worked work={m.work} lang={m.lang ?? "en"} />}
            <div className={cn("text-[13px] leading-relaxed [overflow-wrap:anywhere]", m.from === "you" ? "max-w-[85%] rounded-2xl bg-gray-alpha-200 px-3.5 py-2 text-gray-1000" : m.failed ? "rounded-lg border border-red-500/40 px-3 py-2 text-red-900" : "w-full text-gray-1000")}>
              {m.from === "you" && Boolean(m.images?.length) && (
                <span className="mb-1.5 flex flex-wrap justify-end gap-1.5">
                  {m.images!.map((src, j) => (
                    // eslint-disable-next-line @next/next/no-img-element -- a data URL made in the browser
                    <img key={j} src={src} alt="" className="h-16 max-w-[120px] rounded-lg object-cover" />
                  ))}
                </span>
              )}
              {m.text}
              {m.from === "ai" && m.plan && <PlanCard message={m} lang={m.lang ?? "en"} busy={busy} onApprove={onApprove} onCancel={onCancelPlan} />}
              {m.from === "ai" && m.video && <VideoPlanCard message={m} lang={m.lang ?? "en"} busy={busy} onMake={onMakeVideo} onCancel={onCancelVideo} />}
              {m.from === "ai" && Boolean(m.options?.length) && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {m.options!.map((o) => (
                    <button key={o} type="button" disabled={busy || i !== messages.length - 1} onClick={() => send(o)} className="rounded-full border border-gray-alpha-400 px-2.5 py-1 text-xs text-gray-1000 transition-colors hover:bg-gray-alpha-100 disabled:opacity-40">
                      {o}
                    </button>
                  ))}
                </div>
              )}
              {m.from === "ai" && Boolean(m.changes?.length) && (
                <>
                  <ul className="mt-1.5 space-y-0.5 border-t border-gray-alpha-300 pt-1.5 text-xs text-gray-900">
                    {m.changes!.map((c) => (
                      <li key={c} className="flex items-center gap-1.5">
                        <Check className="size-3 shrink-0" />
                        {c}
                      </li>
                    ))}
                  </ul>
                  {canUndo(m) ? (
                    <button type="button" onClick={() => onUndo(m)} className="mt-1.5 flex items-center gap-1 text-xs font-medium text-gray-1000 underline-offset-2 hover:underline">
                      <Undo2 className="size-3" />
                      {CHAT_WORDS[m.lang ?? "en"].undo}
                    </button>
                  ) : (
                    <span className="mt-1.5 block text-xs text-gray-900">{CHAT_WORDS[m.lang ?? "en"].undone}</span>
                  )}
                </>
              )}
            </div>
            {m.from === "ai" && !m.failed && <CopyAnswer text={m.text} />}
            {m.from === "you" && onRestore && canRestore?.(m) && (
              <button type="button" disabled={busy} onClick={() => onRestore(m)} className="mt-1 flex items-center gap-1 px-1 text-[11px] text-gray-900 opacity-0 transition-opacity hover:text-gray-1000 focus-visible:opacity-100 disabled:opacity-0 group-hover:opacity-100">
                <History className="size-3" />
                {CHAT_WORDS[m.lang ?? "en"].restore}
              </button>
            )}
          </div>
        ))}
        {busy && <Working steps={live} lang={asked} />}
      </div>
      {Boolean(queued?.length) && (
        <ul className="space-y-1 px-1" aria-label={words.queued}>
          {queued!.map((q, i) => (
            <li key={`${i}-${q}`} className="flex items-center gap-2 rounded-xl border border-dashed border-editor-line px-3 py-1.5 text-xs text-gray-900">
              <span className="shrink-0 font-medium text-gray-1000">{words.queued}</span>
              <span className="min-w-0 flex-1 truncate">{q}</span>
              <button type="button" onClick={() => onUnqueue?.(i)} aria-label={words.unqueue} title={words.unqueue} className="flex size-5 shrink-0 items-center justify-center rounded text-gray-900 hover:bg-gray-alpha-200 hover:text-gray-1000">
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
        onDragOver={(e) => attach && e.dataTransfer.types.includes("Files") && e.preventDefault()}
        onDrop={(e) => {
          if (!attach || !e.dataTransfer.files.length) return;
          e.preventDefault();
          void addImages(e.dataTransfer.files);
        }}
        className="rounded-2xl border border-editor-line bg-editor-stage p-2 transition-colors focus-within:border-gray-alpha-600"
      >
        {images.length > 0 && (
          <div className="flex gap-1.5 px-1 pb-1.5 pt-0.5" aria-label={words.references(images.length)}>
            {images.map((src, i) => (
              <span key={i} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- a data URL made in the browser */}
                <img src={src} alt="" className="h-14 max-w-[100px] rounded-lg object-cover" />
                <button type="button" onClick={() => setImages((all) => all.filter((_, j) => j !== i))} aria-label={words.removeImage} title={words.removeImage} className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-gray-1000 text-background-100">
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        )}
        {/* As Cardboard's: a tall box to type in, then a row under it with what it'll look at and the round send button. */}
        <textarea
          ref={box}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            if (!attach) return;
            const files = [...e.clipboardData.items].filter((it) => it.kind === "file").map((it) => it.getAsFile()).filter((f): f is File => Boolean(f));
            if (files.some((f) => f.type.startsWith("image/"))) {
              e.preventDefault();
              void addImages(files);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(text);
            }
          }}
          rows={4}
          maxLength={1000}
          aria-label="Ask AI"
          className="min-h-[96px] w-full resize-none bg-transparent px-1.5 py-1 text-sm text-gray-1000 outline-none"
        />
        <div className="flex items-center justify-between gap-2">
          <p className={cn("min-w-0 truncate px-1.5 text-[11px]", micError ? "text-red-900" : "text-gray-900")}>{micError ?? (mic.state === "listening" ? words.listening : mic.state === "transcribing" ? words.hearing : context)}</p>
          <div className="flex shrink-0 items-center gap-1.5">
            {attach && (
              <>
                <input
                  ref={picker}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  hidden
                  onChange={(e) => {
                    if (e.target.files) void addImages(e.target.files);
                    e.target.value = "";
                  }}
                />
                <button type="button" onClick={() => picker.current?.click()} disabled={images.length >= CHAT_FRAMES.references} aria-label={words.attach} title={words.attach} className="flex size-8 items-center justify-center rounded-full text-gray-900 transition-colors hover:bg-gray-alpha-200 hover:text-gray-1000 disabled:opacity-40">
                  <ImagePlus className="size-4" />
                </button>
              </>
            )}
            {mic.supported && (
              <button
                type="button"
                onClick={() => (setMicError(null), mic.toggle())}
                disabled={mic.state === "transcribing"}
                aria-label={mic.state === "listening" ? words.listening : words.dictate}
                aria-pressed={mic.state === "listening"}
                title={mic.state === "listening" ? words.listening : words.dictate}
                className={cn(
                  "flex size-8 items-center justify-center rounded-full transition-colors disabled:opacity-60",
                  mic.state === "listening" ? "animate-pulse bg-red-600 text-white" : "text-gray-900 hover:bg-gray-alpha-200 hover:text-gray-1000",
                )}
              >
                {mic.state === "transcribing" ? <LoaderCircle className="size-4 animate-spin" /> : <Mic className="size-4" />}
              </button>
            )}
            {stopping ? (
              <button type="button" onClick={onStop} aria-label={words.stop} title={words.stop} className="flex size-8 items-center justify-center rounded-full bg-gray-1000 text-background-100">
                <Square className="size-3 fill-current" />
              </button>
            ) : (
              <button type="submit" disabled={(busy && !queued) || !text.trim()} aria-label="Send" className="flex size-8 items-center justify-center rounded-full bg-gray-1000 text-background-100 transition-opacity disabled:opacity-30">
                {busy && !queued ? <LoaderCircle className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
              </button>
            )}
          </div>
        </div>
      </form>
      {footer}
    </div>
  );
}

/**
 * The agent's plan, as the creator approves it: the summary, its numbered steps with a tick each (all ticked; untick to
 * skip one), Approve and Cancel. Typing a change instead sends it as the next message, and the agent plans again.
 */
function PlanCard({ message, lang, busy, onApprove, onCancel }: { message: ChatMessage; lang: ChatLang; busy: boolean; onApprove?: (m: ChatMessage, steps: number[]) => void; onCancel?: (m: ChatMessage) => void }) {
  const { plan, state } = message.plan!;
  const [kept, setKept] = useState<Set<number>>(() => new Set(plan.steps.map((_, i) => i)));
  const t = CHAT_WORDS[lang];
  const open = state === "open";
  return (
    <div className="mt-2 rounded-xl border border-gray-alpha-400 bg-gray-alpha-100 p-2.5">
      <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-gray-900">
        <ListChecks className="size-3.5" />
        {t.planned(plan.steps.length)}
      </p>
      <ol className="space-y-1">
        {plan.steps.map((step, i) => (
          <li key={i}>
            <label className={cn("flex items-start gap-2 rounded-md px-1 py-1", open && "cursor-pointer hover:bg-gray-alpha-100", !kept.has(i) && "opacity-50")}>
              <input
                type="checkbox"
                checked={kept.has(i)}
                disabled={!open || busy}
                onChange={(e) => setKept((k) => { const next = new Set(k); if (e.target.checked) next.add(i); else next.delete(i); return next; })}
                className="mt-0.5 size-3.5 shrink-0 accent-[#C6FF3D]"
              />
              <span className="min-w-0 text-[13px] leading-snug text-gray-1000">
                <span className="tabular-nums text-gray-900">{i + 1}. </span>
                {step.what}
                {step.where && <span className="block text-xs text-gray-900">{step.where}</span>}
              </span>
            </label>
          </li>
        ))}
      </ol>
      {open ? (
        <>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" disabled={busy || !kept.size} onClick={() => onApprove?.(message, [...kept].sort((a, b) => a - b))} className="flex h-8 items-center gap-1.5 rounded-full bg-[#C6FF3D] px-3 text-[13px] font-medium text-black transition-opacity hover:opacity-90 disabled:opacity-40">
              <Check className="size-3.5" />
              {t.approve(kept.size, kept.size === plan.steps.length)}
            </button>
            <button type="button" disabled={busy} onClick={() => onCancel?.(message)} className="h-8 rounded-full px-3 text-[13px] text-gray-900 hover:bg-gray-alpha-200 hover:text-gray-1000 disabled:opacity-40">
              {t.cancel}
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-gray-900">{t.planHint}</p>
        </>
      ) : (
        <p className="mt-2 text-xs text-gray-900">{state === "approved" ? t.approved : t.cancelled}</p>
      )}
    </div>
  );
}

const SIZES: Record<VideoAsk["format"], string> = { landscape: "16:9", vertical: "9:16", square: "1:1", portrait: "4:5" };

/**
 * A video Ask AI proposes: the website, template, size, length and credits, then Make it and Cancel; once pressed, how
 * the making goes (its step and time while it runs, then made or not).
 */
function VideoPlanCard({ message, lang, busy, onMake, onCancel }: { message: ChatMessage; lang: ChatLang; busy: boolean; onMake?: (m: ChatMessage) => void; onCancel?: (m: ChatMessage) => void }) {
  const card = message.video!;
  const { ask, state } = card;
  const t = CHAT_WORDS[lang].video;
  const credits = creditsFor("newVideo", ask.durationSec, "standard");
  const rows: [string, string][] = [
    [t.website, ask.url.replace(/^https?:\/\//, "").replace(/\/$/, "")],
    [t.template, templateById(ask.template)?.name ?? ask.template],
    [t.size, `${ask.format[0].toUpperCase()}${ask.format.slice(1)} ${SIZES[ask.format]}`],
    [t.length, `${ask.durationSec} s`],
    [t.cost, t.credits(credits)],
  ];
  return (
    <div className="mt-2 rounded-xl border border-gray-alpha-400 bg-gray-alpha-100 p-2.5">
      <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-gray-900">
        <Clapperboard className="size-3.5" />
        {t.title}
      </p>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 px-1 text-[13px]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-gray-900">{label}</dt>
            <dd className="truncate text-gray-1000" title={value}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {ask.notes && <p className="mt-1.5 px-1 text-xs text-gray-900">“{ask.notes}”</p>}
      {state === "open" ? (
        <>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" disabled={busy} onClick={() => onMake?.(message)} className="flex h-8 items-center gap-1.5 rounded-full bg-[#C6FF3D] px-3 text-[13px] font-medium text-black transition-opacity hover:opacity-90 disabled:opacity-40">
              <Clapperboard className="size-3.5" />
              {t.make}
            </button>
            <button type="button" disabled={busy} onClick={() => onCancel?.(message)} className="h-8 rounded-full px-3 text-[13px] text-gray-900 hover:bg-gray-alpha-200 hover:text-gray-1000 disabled:opacity-40">
              {CHAT_WORDS[lang].cancel}
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-gray-900">{card.local ? t.local : t.consent(credits)}</p>
        </>
      ) : state === "starting" || state === "making" ? (
        <div className="mt-2 px-1 text-xs" aria-live="polite">
          <p className="flex items-center gap-1.5 font-medium text-gray-1000">
            <LoaderCircle className="size-3 animate-spin" />
            <span className={SHIMMER}>{t.making}</span>
            {card.seconds !== undefined && <span className="tabular-nums text-gray-900">· {workTime(card.seconds * 1000)}</span>}
          </p>
          {card.step && <p className="mt-0.5 truncate text-gray-900" title={card.step}>{card.step}</p>}
        </div>
      ) : state === "made" ? (
        <p className="mt-2 flex items-start gap-1.5 px-1 text-xs text-gray-1000">
          <Check className="mt-px size-3.5 shrink-0" />
          <span>
            {t.made}
            {card.local && <span className="block text-gray-900">{t.madeHint}</span>}
          </span>
        </p>
      ) : state === "failed" ? (
        <p className="mt-2 px-1 text-xs text-red-900">
          {t.failed}
          {card.error ? `: ${card.error}` : ""}
        </p>
      ) : (
        <p className="mt-2 px-1 text-xs text-gray-900">{CHAT_WORDS[lang].cancelled}</p>
      )}
    </div>
  );
}

// The sweep of light across the step under way ("Looking in Downloads…"), as Claude's and Cardboard's chats have it.
const SHIMMER = "animate-shimmer bg-[linear-gradient(90deg,var(--color-gray-900)_35%,var(--color-gray-1000)_50%,var(--color-gray-900)_65%)] bg-[length:200%_100%] bg-clip-text text-transparent";

/**
 * While the assistant works: one line, "Working for 12s ›", shimmering, as Cardboard's chat has it; a click opens its
 * steps as they happen (done, under way, to come), another closes them.
 */
function Working({ steps, lang }: { steps?: WorkStep[] | null; lang: ChatLang }) {
  const [started] = useState(() => Date.now());
  const [now, setNow] = useState(started);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <Fold label={<span className={SHIMMER}>{CHAT_WORDS[lang].workingFor(workTime(now - started))}</span>} steps={steps ?? []} lang={lang} live />
  );
}

/** "Worked for 4s ›" over an answer, closed; a click opens the steps the assistant took. */
function Worked({ work, lang }: { work: NonNullable<ChatMessage["work"]>; lang: ChatLang }) {
  return <Fold label={CHAT_WORDS[lang].workedFor(workTime(work.ms))} steps={work.steps} lang={lang} />;
}

/** A line that opens the assistant's steps under it, and closes them again. `live`: they're still happening. */
function Fold({ label, steps, lang, live }: { label: React.ReactNode; steps: WorkStep[]; lang: ChatLang; live?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={cn("max-w-[85%]", !live && "mb-1.5")} role={live ? "status" : undefined}>
      <button type="button" onClick={() => setOpen((o) => !o)} disabled={!steps.length} aria-expanded={open} className="flex items-center gap-1 text-[13px] text-gray-900 transition-colors hover:text-gray-1000 disabled:cursor-default">
        {label}
        {steps.length > 0 && <ChevronRight className={cn("size-3.5 transition-transform duration-200", open && "rotate-90")} />}
      </button>
      {/* Its height eases open and closed (a grid row from 0fr to 1fr). */}
      <div className={cn("grid transition-[grid-template-rows,opacity] duration-200 ease-out", open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
        <div className="overflow-hidden" aria-hidden={!open}>
          <Chain steps={steps} lang={lang} />
        </div>
      </div>
    </div>
  );
}

/**
 * The assistant's steps as a chain: a tick for each step done, a spinner for the one under way (its title shimmering,
 * "In progress" beside it), an empty ring for those to come, a line joining them, their details as dots under each.
 * The look follows odysseyui's Thought Chain on 21st.dev (the component Syed sent, 3 Nov), drawn with our own tokens
 * and no extra packages.
 */
function Chain({ steps, lang }: { steps: WorkStep[]; lang: ChatLang }) {
  return (
    <ol>
      {steps.map((step, i) => {
        const status = step.status ?? "done";
        return (
          <li key={i} className="flex gap-3 pt-2 motion-safe:animate-word-in">
            <div className="flex shrink-0 flex-col items-center">
              {status === "done" ? (
                <span className="flex size-4 items-center justify-center rounded-full bg-gray-1000 text-background-100">
                  <Check className="size-2.5" strokeWidth={3} />
                </span>
              ) : status === "active" ? (
                <LoaderCircle className="size-4 animate-spin text-gray-1000" />
              ) : (
                <span className="size-4 rounded-full border border-gray-alpha-500" />
              )}
              {i < steps.length - 1 && <span className={cn("mt-1 w-px flex-1", status === "done" ? "bg-gray-alpha-600" : "bg-gray-alpha-400")} />}
            </div>
            <div className="min-w-0 pb-1">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium leading-4">
                <span className={status === "active" ? SHIMMER : status === "pending" ? "text-gray-900" : "text-gray-1000"}>{step.title}</span>
                {status === "active" && <span className="rounded-full border border-gray-alpha-400 px-1.5 py-px text-[10px] font-normal text-gray-900">{CHAT_WORDS[lang].inProgress}</span>}
              </p>
              {status !== "pending" &&
                step.items?.map((item, k) => (
                  <p key={k} className="mt-1 flex gap-2 text-xs leading-relaxed text-gray-900 [overflow-wrap:anywhere]">
                    <span className="mt-[7px] size-1 shrink-0 rounded-full bg-gray-alpha-500" />
                    {item}
                  </p>
                ))}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Under an answer, as Cardboard's chat: copy its text. */
function CopyAnswer({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    void navigator.clipboard
      ?.writeText(text)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {});
  return (
    <button type="button" onClick={copy} aria-label={copied ? "Copied" : "Copy the answer"} title={copied ? "Copied" : "Copy"} className="mt-1 flex size-6 items-center justify-center rounded-md text-gray-900 opacity-70 transition hover:bg-gray-alpha-100 hover:text-gray-1000 hover:opacity-100">
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
    </button>
  );
}
