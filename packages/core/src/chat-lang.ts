// Which language a chat message is in: English, Hinglish (Hindi in Latin letters) or Hindi in Devanagari. The editor
// labels its steps by it (web/components/reels/chat-lang.ts), and Ask AI's agent is told to reply in the same one.

export type ChatLang = "en" | "hinglish" | "hindi";

// Words that only Hinglish uses (English's "do", "me", "main", "par", "to" and the like left out, so English stays English).
const HINGLISH = new Set(
  "karo kar kr kro krdo kardo karde kardena krna karna kariye kijiye hai hain hy ko ka ki ke mein wala wali wale hatao hata hatado hatana lagao laga lagado lagana daalo dalo daal dal rakho rakh thoda thode thodi aur nahi nai nahin sab sabhi saare wapas vapas pehle pahle phir fir bada bade badi chhota chota chhote chote peela peele pila laal lal neela nila hara kala safed upar neeche niche yahan yaha wahan waha kya kaise kyun ye yeh woh bana banao banado accha acha achha kaat kato kaatdo bhi sirf jaisa jaise jaisi mujhe mera meri mere abhi chahiye dikhao lao bolo zyada jyada kam halka halki tez dheere shuru aakhir baaki baki"
    .split(" "),
);

export function chatLang(text: string): ChatLang {
  // Words in double quotes are what they want shown on the video, not how they're talking: left out, unless that's all.
  const own = text.replace(/["“][^"”]*["”]/g, " ").trim() ? text.replace(/["“][^"”]*["”]/g, " ") : text;
  if (/[ऀ-ॿ]/.test(own)) return "hindi";
  const words = own.toLowerCase().match(/[a-z]+/g) ?? [];
  return words.some((w) => HINGLISH.has(w)) ? "hinglish" : "en";
}

/** What the model is told to reply in, for a message's language. */
export const REPLY_IN: Record<ChatLang, string> = {
  en: "English",
  hinglish: "Hinglish (Hindi in Latin letters, mixed with English as they write it; never Devanagari)",
  hindi: "Hindi in Devanagari",
};
