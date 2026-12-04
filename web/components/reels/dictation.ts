"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Speak to Ask AI instead of typing (Taibanaz, 4 Dec: "jo bhi likhugi ya bolugi"). The words go into the box for her to
 * read and send; nothing is sent by itself.
 *
 * - Local development: the browser records, and /api/local/dictate writes it down with OpenAI's whisper-1 (the root
 *   .env's key), as the clip's captions are made, nudged towards Hinglish in Latin letters.
 * - Elsewhere, until the render Worker has a route for it (Syed): the browser's own speech recognition where it has one
 *   (Chrome, Edge, Safari), in Indian English. Without either, there's no mic button.
 */
export type DictationState = "idle" | "listening" | "transcribing";

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type RecognitionClass = new () => Recognition;

const LOCAL = process.env.NODE_ENV === "development";

function recognitionClass(): RecognitionClass | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** The mic: whether it's here, its state, and start/stop. `onText` gets the words said (whole, once written down). */
export function useDictation(onText: (text: string) => void, onError: (message: string) => void) {
  const [state, setState] = useState<DictationState>("idle");
  const [supported, setSupported] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const text = useRef(onText);
  const fail = useRef(onError);
  text.current = onText;
  fail.current = onError;

  // Known only in the browser (after the first render, so the server's HTML matches).
  useEffect(() => {
    setSupported((LOCAL && typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia)) || Boolean(recognitionClass()));
  }, []);
  // A mic left on when the editor closes is turned off.
  useEffect(
    () => () => {
      recorder.current?.stream.getTracks().forEach((t) => t.stop());
      recognition.current?.stop();
    },
    [],
  );

  async function record() {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      fail.current("mic");
      return;
    }
    const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      recorder.current = null;
      const audio = new Blob(parts, { type: rec.mimeType || "audio/webm" });
      if (audio.size < 1500) return setState("idle");
      setState("transcribing");
      const form = new FormData();
      form.append("audio", audio, audio.type.includes("mp4") ? "speech.mp4" : "speech.webm");
      const res = await fetch("/api/local/dictate", { method: "POST", body: form }).catch(() => null);
      const body = (res ? await res.json().catch(() => ({})) : {}) as { text?: string; error?: string };
      setState("idle");
      if (body.text?.trim()) text.current(body.text.trim());
      else fail.current(body.error ?? "That couldn't be written down. Try again, or type it.");
    };
    recorder.current = rec;
    rec.start();
    setState("listening");
  }

  function recognize() {
    const Class = recognitionClass();
    if (!Class) return;
    const r = new Class();
    r.lang = "en-IN";
    r.continuous = true;
    r.interimResults = false;
    let said = "";
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) said += `${e.results[i][0].transcript} `;
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") fail.current("mic");
    };
    r.onend = () => {
      recognition.current = null;
      setState("idle");
      if (said.trim()) text.current(said.trim());
    };
    recognition.current = r;
    r.start();
    setState("listening");
  }

  const toggle = () => {
    if (state === "transcribing") return;
    if (state === "listening") {
      recorder.current?.stop();
      recognition.current?.stop();
      return;
    }
    if (LOCAL && typeof MediaRecorder !== "undefined") void record();
    else recognize();
  };

  return { supported, state, toggle };
}
