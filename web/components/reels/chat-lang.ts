// Ask AI's own words around an answer ("Worked for 4s", its steps, Undo this) in the language the customer typed in:
// English, Hinglish (Hindi in Latin letters) or Hindi in Devanagari (Taibanaz, 17 Nov: the thoughts in English when they
// write English, in Hindi when they write Hindi). The answer itself comes from the model, which replies in kind.

import { chatLang, type ChatLang } from "@launchreel/core/chat-lang";

export { chatLang, type ChatLang };

type Words = {
  read: string;
  looked: string;
  at: (time: string) => string;
  captionWords: (n: number) => string;
  frames: (n: number) => string;
  noCaptions: string;
  workedOut: (n: number) => string;
  checked: string;
  made: string;
  nothing: string;
  working: string;
  making: string;
  writing: string;
  lookingIn: (where: string) => string;
  lookingFor: (file: string) => string;
  newest: string;
  found: (name: string) => string;
  inFolder: (where: string) => string;
  library: string;
  lookedIn: (where: string) => string;
  noneNamed: (file: string) => string;
  noVideo: string;
  opened: (where: string) => string;
  toChoose: string;
  kept: string;
  workedFor: (time: string) => string;
  workingFor: (time: string) => string;
  inProgress: string;
  undo: string;
  undone: string;
  // The agent's plan (Taibanaz, 3 Dec 2026): its card, its buttons, and what it did.
  planning: string;
  planned: (n: number) => string;
  did: string;
  /** The agent's check of its own work: each part of the request, done or not. */
  review: string;
  approve: (n: number, all: boolean) => string;
  cancel: string;
  planHint: string;
  approved: string;
  cancelled: string;
  running: string;
  smallEdits: string;
  smallEditsHint: string;
  /** Stop, queued messages and the mic (as Cardboard's chat: stop anytime, queue while it works). */
  stop: string;
  stopped: string;
  queued: string;
  unqueue: string;
  dictate: string;
  listening: string;
  hearing: string;
  micBlocked: string;
  /** Checkpoints: the video back to how it was when a message was sent. */
  restore: string;
  /** Reference pictures attached to a message ("make it like this"). */
  attach: string;
  references: (n: number) => string;
  removeImage: string;
  badImage: string;
  restored: string;
  // A video Ask AI proposes in the empty editor (Taibanaz, 3 Dec 2026): its card and how the making goes.
  video: { title: string; website: string; template: string; size: string; length: string; cost: string; credits: (n: number) => string; make: string; making: string; made: string; madeHint: string; failed: string; consent: (n: number) => string; local: string };
};

export const CHAT_WORDS: Record<ChatLang, Words> = {
  en: {
    read: "Read your request",
    looked: "Looked at the reel",
    at: (t) => `At ${t}`,
    captionWords: (n) => `${n} caption words`,
    frames: (n) => `${n} frames of the video`,
    noCaptions: "No captions yet",
    workedOut: (n) => `Worked out ${n} change${n === 1 ? "" : "s"}`,
    checked: "Checked them against your reel",
    made: "Made them in your reel",
    nothing: "Found nothing to change",
    working: "Working out the changes",
    making: "Making them in your reel",
    writing: "Writing the answer",
    lookingIn: (w) => `Looking in ${w}`,
    lookingFor: (f) => `For ${f}`,
    newest: "For your newest video",
    found: (n) => `Found ${n}`,
    inFolder: (w) => `In ${w}`,
    library: "Put it in the library",
    lookedIn: (w) => `Looked in ${w}`,
    noneNamed: (f) => `No video named ${f} there`,
    noVideo: "No video there",
    opened: (w) => `Opened ${w}`,
    toChoose: "For you to choose the video",
    kept: "Kept your edit for the clip",
    workedFor: (t) => `Worked for ${t}`,
    workingFor: (t) => `Working for ${t}`,
    inProgress: "In progress",
    undo: "Undo this",
    undone: "Undone",
    planning: "Making a plan",
    planned: (n) => `Planned ${n} step${n === 1 ? "" : "s"}`,
    did: "What it did",
    review: "Checked against your request",
    approve: (n, all) => (all ? "Approve all" : `Approve ${n} step${n === 1 ? "" : "s"}`),
    cancel: "Cancel",
    planHint: "Untick a step to skip it, or type what to change.",
    approved: "Approved",
    cancelled: "Cancelled",
    running: "Making the approved steps",
    smallEdits: "Just do small edits",
    smallEditsHint: "Up to 3 changes with no cuts happen at once; bigger edits show a plan first.",
    stop: "Stop",
    stopped: "Stopped. Nothing was changed.",
    queued: "Next",
    unqueue: "Remove from the queue",
    dictate: "Speak your request",
    listening: "Listening… click to stop",
    hearing: "Writing down what you said…",
    micBlocked: "The microphone isn't allowed in this browser.",
    restore: "Restore to here",
    attach: "Attach a picture to match (or paste one)",
    references: (n) => (n === 1 ? "Your picture" : `Your ${n} pictures`),
    removeImage: "Remove the picture",
    badImage: "That picture couldn't be read: try a JPEG or PNG.",
    restored: "The video is back to how it was before that message. Undo brings the changes back.",
    video: {
      title: "The video",
      website: "Website",
      template: "Template",
      size: "Size",
      length: "Length",
      cost: "Cost",
      credits: (n) => `${n} credit${n === 1 ? "" : "s"}`,
      make: "Make it",
      making: "Making your video",
      made: "Made",
      madeHint: "It's in the library: click it to open it in the editor.",
      failed: "Not made",
      consent: (n) => `Make it spends ${n} credit${n === 1 ? "" : "s"}, and you confirm you own the product or may promote it.`,
      local: "On this computer: made in Docker, 20–40 minutes, about $1–4 of OpenAI.",
    },
  },
  hinglish: {
    read: "Aapki baat padhi",
    looked: "Reel dekhi",
    at: (t) => `${t} par`,
    captionWords: (n) => `${n} caption shabd`,
    frames: (n) => `Video ke ${n} frame`,
    noCaptions: "Abhi captions nahi hain",
    workedOut: (n) => `${n} badlav tay kiye`,
    checked: "Reel se mila ke jaanche",
    made: "Reel me laga diye",
    nothing: "Badalne ko kuch nahi mila",
    working: "Badlav tay kar raha hai",
    making: "Reel me laga raha hai",
    writing: "Jawab likh raha hai",
    lookingIn: (w) => `${w} me dekh raha hai`,
    lookingFor: (f) => `${f} ke liye`,
    newest: "Aapki sabse nayi video ke liye",
    found: (n) => `${n} mil gayi`,
    inFolder: (w) => `${w} me`,
    library: "Library me rakh di",
    lookedIn: (w) => `${w} me dekha`,
    noneNamed: (f) => `Wahan ${f} naam ki video nahi hai`,
    noVideo: "Wahan koi video nahi hai",
    opened: (w) => `${w} khola`,
    toChoose: "Aap video chun lein",
    kept: "Clip ke liye aapka edit rakh liya",
    workedFor: (t) => `${t} kaam kiya`,
    workingFor: (t) => `${t} se kaam chal raha hai`,
    inProgress: "Chal raha hai",
    undo: "Ise wapas karo",
    undone: "Wapas ho gaya",
    planning: "Plan bana raha hai",
    planned: (n) => `${n} step ka plan banaya`,
    did: "Kya kiya",
    review: "Aapki request se milaya",
    approve: (n, all) => (all ? "Sab approve karo" : `${n} step approve karo`),
    cancel: "Rehne do",
    planHint: "Koi step nahi chahiye to uska tick hatao, ya likho kya badalna hai.",
    approved: "Approve ho gaya",
    cancelled: "Cancel ho gaya",
    running: "Approve kiye steps laga raha hai",
    smallEdits: "Chhote edit seedhe karo",
    smallEditsHint: "3 tak badlav, bina cut ke, turant ho jaate hain; bade edit pehle plan dikhate hain.",
    stop: "Roko",
    stopped: "Rok diya. Kuch nahi badla.",
    queued: "Agla",
    unqueue: "Queue se hatao",
    dictate: "Bolke likhwao",
    listening: "Sun rahe hain… rokne ke liye click karo",
    hearing: "Aapki baat likh rahe hain…",
    micBlocked: "Is browser me microphone ki ijazat nahi hai.",
    restore: "Yahan tak wapas jao",
    attach: "Match karne ke liye photo lagao (ya paste karo)",
    references: (n) => (n === 1 ? "Aapki photo" : `Aapki ${n} photos`),
    removeImage: "Photo hatao",
    badImage: "Ye photo padhi nahi ja saki: JPEG ya PNG try karo.",
    restored: "Video us message se pehle jaisi ho gayi. Undo se badlav wapas aa jayenge.",
    video: {
      title: "Video",
      website: "Website",
      template: "Template",
      size: "Size",
      length: "Lambai",
      cost: "Kharcha",
      credits: (n) => `${n} credit`,
      make: "Banao",
      making: "Video ban raha hai",
      made: "Ban gaya",
      madeHint: "Library mein hai: editor mein kholne ke liye us par click karo.",
      failed: "Nahi bana",
      consent: (n) => `Banao dabane par ${n} credit lagenge, aur aap confirm karte ho ki product aapka hai ya aap use promote kar sakte ho.`,
      local: "Is computer par: Docker mein banega, 20–40 minute, lagbhag $1–4 OpenAI ka kharcha.",
    },
  },
  hindi: {
    read: "आपकी बात पढ़ी",
    looked: "रील देखी",
    at: (t) => `${t} पर`,
    captionWords: (n) => `${n} कैप्शन शब्द`,
    frames: (n) => `वीडियो के ${n} फ़्रेम`,
    noCaptions: "अभी कैप्शन नहीं हैं",
    workedOut: (n) => `${n} बदलाव तय किए`,
    checked: "रील से मिलाकर जाँचे",
    made: "रील में लगा दिए",
    nothing: "बदलने को कुछ नहीं मिला",
    working: "बदलाव तय कर रहा है",
    making: "रील में लगा रहा है",
    writing: "जवाब लिख रहा है",
    lookingIn: (w) => `${w} में देख रहा है`,
    lookingFor: (f) => `${f} के लिए`,
    newest: "आपकी सबसे नई वीडियो के लिए",
    found: (n) => `${n} मिल गई`,
    inFolder: (w) => `${w} में`,
    library: "लाइब्रेरी में रख दी",
    lookedIn: (w) => `${w} में देखा`,
    noneNamed: (f) => `वहाँ ${f} नाम की वीडियो नहीं है`,
    noVideo: "वहाँ कोई वीडियो नहीं है",
    opened: (w) => `${w} खोला`,
    toChoose: "आप वीडियो चुन लें",
    kept: "क्लिप के लिए आपका एडिट रख लिया",
    workedFor: (t) => `${t} काम किया`,
    workingFor: (t) => `${t} से काम चल रहा है`,
    inProgress: "चल रहा है",
    undo: "इसे वापस करो",
    undone: "वापस हो गया",
    planning: "योजना बना रहा है",
    planned: (n) => `${n} कदम की योजना बनाई`,
    did: "क्या किया",
    review: "आपकी बात से मिलाया",
    approve: (n, all) => (all ? "सब मंज़ूर करो" : `${n} कदम मंज़ूर करो`),
    cancel: "रहने दो",
    planHint: "जो कदम नहीं चाहिए उसका टिक हटाएँ, या लिखें क्या बदलना है।",
    approved: "मंज़ूर हो गया",
    cancelled: "रद्द हो गया",
    running: "मंज़ूर कदम लगा रहा है",
    smallEdits: "छोटे एडिट सीधे करो",
    smallEditsHint: "3 तक बदलाव, बिना कट के, तुरंत हो जाते हैं; बड़े एडिट पहले योजना दिखाते हैं।",
    stop: "रोको",
    stopped: "रोक दिया। कुछ नहीं बदला।",
    queued: "अगला",
    unqueue: "कतार से हटाओ",
    dictate: "बोलकर लिखवाओ",
    listening: "सुन रहे हैं… रोकने के लिए क्लिक करो",
    hearing: "आपकी बात लिख रहे हैं…",
    micBlocked: "इस ब्राउज़र में माइक्रोफ़ोन की इजाज़त नहीं है।",
    restore: "यहाँ तक वापस जाओ",
    attach: "मिलाने के लिए फ़ोटो लगाओ (या पेस्ट करो)",
    references: (n) => (n === 1 ? "आपकी फ़ोटो" : `आपकी ${n} फ़ोटो`),
    removeImage: "फ़ोटो हटाओ",
    badImage: "यह फ़ोटो पढ़ी नहीं जा सकी: JPEG या PNG आज़माओ।",
    restored: "वीडियो उस मैसेज से पहले जैसी हो गई। Undo से बदलाव वापस आ जाएँगे।",
    video: {
      title: "वीडियो",
      website: "वेबसाइट",
      template: "टेम्पलेट",
      size: "आकार",
      length: "लंबाई",
      cost: "ख़र्च",
      credits: (n) => `${n} क्रेडिट`,
      make: "बनाओ",
      making: "वीडियो बन रहा है",
      made: "बन गया",
      madeHint: "लाइब्रेरी में है: एडिटर में खोलने के लिए उस पर क्लिक करें।",
      failed: "नहीं बना",
      consent: (n) => `बनाओ दबाने पर ${n} क्रेडिट लगेंगे, और आप पुष्टि करते हैं कि प्रोडक्ट आपका है या आप उसका प्रचार कर सकते हैं।`,
      local: "इस कंप्यूटर पर: Docker में बनेगा, 20–40 मिनट, लगभग $1–4 OpenAI का ख़र्च।",
    },
  },
};

/**
 * A line from the agent's own steps ("Made 1 change: caption look", "Checked the reel: all good"), in the language of
 * the message: the agent writes them in English, and the steps around them follow the customer's language. The names
 * of the changes stay as the editor names them.
 */
export function traceLine(line: string, lang: ChatLang): string {
  if (lang === "en") return line;
  const hi = lang === "hindi";
  let m: RegExpMatchArray | null;
  if ((m = line.match(/^Made (\d+) approved steps? \((\d+) changes?\)$/))) return hi ? `मंज़ूर किए ${m[1]} कदम पूरे किए (${m[2]} बदलाव)` : `${m[1]} approved step pure kiye (${m[2]} badlaav)`;
  if ((m = line.match(/^Made (\d+) changes?: (.*)$/))) return hi ? `${m[1]} बदलाव किए: ${m[2]}` : `${m[1]} badlaav kiye: ${m[2]}`;
  if (line === "Checked the reel: all good") return hi ? "रील जाँची: सब ठीक" : "Reel check ki: sab theek";
  if ((m = line.match(/^Checked the reel: (\d+) to fix$/))) return hi ? `रील जाँची: ${m[1]} ठीक करने हैं` : `Reel check ki: ${m[1]} theek karne hain`;
  if ((m = line.match(/^Read the transcript(.*)$/))) return hi ? `बोले गए शब्द पढ़े${m[1]}` : `Bole gaye shabd padhe${m[1]}`;
  if ((m = line.match(/^Searched for (.*): (\d+) found$/))) return hi ? `${m[1]} खोजा: ${m[2]} मिले` : `${m[1]} dhundha: ${m[2]} mile`;
  if ((m = line.match(/^Planned (\d+) steps?$/))) return hi ? `${m[1]} कदम की योजना बनाई` : `${m[1]} step ka plan banaya`;
  return line;
}
