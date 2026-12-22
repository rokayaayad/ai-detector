import type { Lang } from "./model";

export type TextSign = "leftover" | "transition" | "conclusion" | "cliche" | "inflated" | "contrast" | "dash" | "vague" | "uniform" | "opening" | "repeat" | "triplet";
export type TextGroup = "Phrasing" | "Transitions" | "Structure" | "Substance";

export const TEXT_SIGNS: Record<TextSign, { group: TextGroup; name: string; fix: string; weight: number }> = {
  leftover: { group: "Substance", name: "Chatbot leftovers", fix: "Delete it", weight: 5 },
  vague: { group: "Substance", name: "Source not named", fix: "Name the study or the person, or cut the claim", weight: 1 },
  transition: { group: "Transitions", name: "Robotic transitions", fix: "Start with the point", weight: 1.8 },
  conclusion: { group: "Transitions", name: "Announced conclusions", fix: "Say it without announcing it", weight: 1.8 },
  cliche: { group: "Phrasing", name: "Clichés", fix: "Use the plain words", weight: 2.4 },
  inflated: { group: "Phrasing", name: "Inflated wording", fix: "Use the shorter word", weight: 1.3 },
  contrast: { group: "Phrasing", name: "“Not only, but also”", fix: "State both things directly", weight: 1.8 },
  dash: { group: "Phrasing", name: "Dash habit", fix: "Use a comma or a new sentence", weight: 0.9 },
  repeat: { group: "Structure", name: "Repeated phrases", fix: "Say it once, or reword it", weight: 0.8 },
  opening: { group: "Structure", name: "Same sentence openings", fix: "Vary how sentences begin", weight: 0.8 },
  uniform: { group: "Structure", name: "Uniform sentence length", fix: "Mix short and long sentences", weight: 0.7 },
  triplet: { group: "Structure", name: "Lists of three", fix: "Keep the items that matter", weight: 0.6 },
};

export interface Rule {
  sign: TextSign;
  lang: Lang;
  re: RegExp;
  /** Replacement. Undefined means a person has to rewrite it. */
  to?: string | ((...groups: string[]) => string);
}

const START = "(?<=^|[.!?؟…][\"'”’»)]*\\s+)";
const en = (sign: TextSign, pattern: string, to?: Rule["to"]): Rule => ({ sign, lang: "en", re: new RegExp(`(?<![\\w'’-])(?:${pattern})${pattern.endsWith(" ") ? "" : "(?![\\w’'])"}`, "gi"), to });
/** Needs the comma: "Significantly, sales rose" is an announcement, "Significantly more people came" is not. */
const opener = (sign: TextSign, pattern: string, to = ""): Rule => ({ sign, lang: "en", re: new RegExp(`${START}(?:${pattern}),\\s+`, "gi"), to });

/** All four forms of a verb, each swapped for the same form of a plainer one. */
const verb = (sign: TextSign, stem: string, forms: [string, string, string, string], next = ""): Rule[] => {
  const e = stem.endsWith("e");
  const base = e ? stem.slice(0, -1) : stem;
  return [[stem, forms[0]], [`${stem}s`, forms[1]], [`${base}ing`, forms[2]], [`${base}ed`, forms[3]]].map(([from, to]) => en(sign, `${from}${next}`, to));
};
const OBJECT = "(?= (?:the|a|an|our|your|their|its|his|her|this|these|that|how|why|data|technology|AI|new|both)\\b)";
const PLURAL = "(?= (?:[\\w-]+ ){0,2}?[\\w-]+s\\b)";

const ENGLISH: Rule[] = [
  { sign: "leftover", lang: "en", re: new RegExp(`${START}(?:(?:certainly|absolutely|of course|sure|great question)!\\s*(?:here(?:'|’| i)s [^.!?:]*[.!?:]+)?|(?:as an AI(?: language)? model|I hope this (?:helps|(?:email |message )?finds you well))[^.!?]*[.!?]*|here(?:'|’| i)s (?:a|an|the|your) (?:[\\w-]+ ){0,4}(?:version|draft|essay|article|summary|rewrite)\\b[^.!?:]*:)\\s*`, "gi"), to: "" },
  // People write these in real emails too, so they are marked but never deleted.
  { sign: "leftover", lang: "en", re: new RegExp(`${START}(?:let me know if you(?:'|’)?(?:d| would) like me to|feel free to (?:ask|adjust|modify))`, "gi") },
  opener("conclusion", "in conclusion|in summary|to summari[sz]e|to sum up|to conclude|in closing|all in all|in essence|ultimately|overall"),
  opener("transition", "moreover|furthermore|additionally|in addition(?: to this| to that)?|notably|importantly|significantly|interestingly|with that in mind|by the same token|in light of this"),
  // These carry meaning (cause, order, contrast), so a shorter word takes their place.
  opener("transition", "consequently|as a result of this", "So "),
  opener("transition", "subsequently", "Then "),
  opener("transition", "that being said|that said|having said that", "Still, "),
  en("transition", "it goes without saying that ", ""),
  en("transition", "it(?:'|’| i)s (?:(?:also )?(?:important|worth|crucial|essential|vital) (?:to (?:note|remember|recogni[sz]e|understand|mention|highlight|emphasi[sz]e)|noting|mentioning|remembering)) that ", ""),
  en("transition", "it (?:should|must) be (?:noted|mentioned|emphasi[sz]ed) that ", ""),

  opener("cliche", "in (?:today['’]s|the|our) (?:[\\w-]+,? ){0,3}(?:world|era|age|landscape|society)(?= ?,)|in an (?:era|age) of [\\w ]{3,40}(?=,)|in the (?:fast-paced|ever-changing|ever-evolving) world of [\\w ]{3,30}(?=,)"),
  en("cliche", "in today['’]s (?:[\\w-]+,? ){0,3}(?:world|era|age|landscape|society)", "today"),
  ...([["delve", "look"], ["delves", "looks"], ["delving", "looking"], ["delved", "looked"]] as const).map(([a, b]) => en("cliche", `${a} (?:deep(?:er|ly)? )?into`, `${b} at`)),
  ...([["dive", "look"], ["dives", "looks"], ["diving", "looking"]] as const).map(([a, b]) => en("cliche", `${a} deep(?:er)? into`, `${b} closely at`)),
  en("cliche", "(?:stands|serves) as a (?:[\\w-]+ )?testament to|is a (?:[\\w-]+ )?testament to", "shows"),
  en("cliche", "(?:stand|serve) as a (?:[\\w-]+ )?testament to", "show"),
  en("cliche", "a (?:[\\w-]+ )?testament to", "proof of"),
  en("cliche", "(rich |vibrant |intricate |complex )?tapestry of", "mix of"),
  en("cliche", "in the realms? of", "in"),
  en("cliche", "(?:ever-evolving|ever-changing|rapidly evolving|dynamic) landscape", "changing field"),
  en("cliche", "navigat(e|es|ing|ed) (?:through )?the (?:complexities|intricacies|challenges) of", (form) => ({ e: "deal with", es: "deals with", ing: "dealing with", ed: "dealt with" })[form.toLowerCase()] ?? "deal with"),
  en("cliche", "(?:unlock|harness|unleash)(ing|es|s|ed)? the (?:full |true )?(?:power|potential) of", (form) => (({ ing: "using", es: "uses", s: "uses", ed: "used" }) as Record<string, string>)[form?.toLowerCase()] ?? "use"),
  en("cliche", "(?<=\\b(?:can|could|will|would|may|might|must|should|to)(?: also)? )play an? (?:absolutely )?(?:crucial|vital|pivotal|key|significant|central|important|essential|critical) role in", "be important for"),
  en("cliche", "(?<!\\b(?:not|n['’]t|do|does|did)(?: also)? )play(s|ing|ed)? an? (?:absolutely )?(?:crucial|vital|pivotal|key|significant|central|important|essential|critical) role in", (form) => (({ s: "is important for", ing: "being important for", ed: "mattered for" }) as Record<string, string>)[form?.toLowerCase()] ?? "are important for"),
  en("cliche", "game[- ]changer", "big change"),
  en("cliche", "game[- ]changing", "new"),
  en("cliche", "paradigm shift|double-edged sword|beacon of [\\w-]+|embark(?:s|ing|ed)? on an? [\\w ]*?journey|at the forefront of|the world of [\\w-]+ is|only time will tell|treasure trove|cornerstone of|pushing the boundaries"),
  en("cliche", "(?:seamlessly|effortlessly) ", ""),
  en("cliche", "(?:cutting-edge|state-of-the-art|groundbreaking)(?= (?!(?:in|of|for|and|or|is|was|to)\\b)[a-z])", "new"),
  en("cliche", "whether you(?:'|’)?(?: a|)re an? [^,.]{3,40} or an? [^,.]{3,40}"),

  ...verb("inflated", "utilize", ["use", "uses", "using", "used"]),
  ...verb("inflated", "utilise", ["use", "uses", "using", "used"]),
  ...verb("inflated", "leverage", ["use", "uses", "using", "used"], OBJECT),
  ...verb("inflated", "facilitate", ["help", "helps", "helping", "helped"]),
  ...verb("inflated", "underscore", ["show", "shows", "showing", "showed"], OBJECT),
  ...verb("inflated", "showcase", ["show", "shows", "showing", "showed"], OBJECT),
  ...verb("inflated", "foster", ["build", "builds", "building", "built"], "(?! (?:child|care|parent|home|famil))"),
  ...verb("inflated", "commence", ["start", "starts", "starting", "started"]),
  en("inflated", "endeavou?r(?:s|ed|ing)? to"),
  en("inflated", "in order to", "to"),
  en("inflated", "due to the fact that", "because"),
  en("inflated", "at this point in time", "now"),
  en("inflated", `a (?:wide|broad|diverse|vast) (?:range|array|variety) of${PLURAL}|an array of${PLURAL}|a myriad of|myriad${PLURAL}|a plethora of|a multitude of`, "many"),
  en("inflated", "multifaceted", "complex"),
  en("inflated", "meticulously", "carefully"),
  en("inflated", "meticulous", "careful"),
  en("inflated", "(?:invaluable|indispensable)", "useful"),
  en("inflated", "profoundly", "deeply"),

  // The subject stays in front, so dropping both halves of the frame leaves "X improves A and reduces B".
  { sign: "contrast", lang: "en", re: /(?<=[a-z,] )not (?:only|just|merely) (?!do|does|did|is|are|was|were|can|will|has|have)([^.!?;]{3,120}?),? but (?:also |it also |they also )(?=\w)/gi, to: (first) => `${first} and ` },
  en("contrast", "not (?:only|just|merely)(?= [^.!?]{3,120} but\\b)|(?:is|are|was)(?:n(?:'|’)t| not) (?:just|merely|only|simply) (?:about )?[^.!?;,—–]{2,60}(?:[,;]| ?[—–]) ?(?:it|they)(?:'|’)?(?:s| is|re| are)"),
  en("vague", "(?:studies|research|surveys|reports) (?:show|suggest|indicate|have shown|has shown|shows|suggests|indicates)|(?:many )?experts (?:agree|say|believe|argue)|it is (?:widely|generally) (?:believed|accepted|known)|many people believe"),
];

const MARKS = "[\\u064B-\\u0652\\u0640]*";
/** Matches Arabic whatever the vowel marks, hamza seats and final letter shapes. */
export const loose = (phrase: string) =>
  phrase.replace(/[\u0621-\u064A]/g, (ch) => {
    const set = /[اأإآ]/.test(ch) ? "[اأإآ]" : /[ىي]/.test(ch) ? "[ىي]" : /[ةه]/.test(ch) && ch === "ة" ? "[ةه]" : ch;
    return `${set}${MARKS}`;
  });
const LETTER = "[\\p{L}\\p{M}]";
/** Keeps an attached و or ف when the phrase after it changes. */
const ar = (sign: TextSign, phrase: string, to?: Rule["to"]): Rule => ({
  sign, lang: "ar",
  re: new RegExp(`(?<!${LETTER})([وف]?)(?:${loose(phrase)})(?!${LETTER})`, "gu"),
  to: to === undefined ? undefined : (prefix, ...rest) => {
    const next = typeof to === "string" ? to : to(...rest);
    // "وإن" would read as "even if", so that one replacement asks for its و to be dropped.
    return next.startsWith("\u2060") ? next.slice(1) : (prefix ?? "") + next;
  },
});
const arOpener = (sign: TextSign, phrase: string): Rule => ({ sign, lang: "ar", re: new RegExp(`${START}[وف]?(?:${loose(phrase)})(?:\\s*[،,:]\\s*|\\s+(?=${loose("(?:فإن|يمكن|نجد|تعد|يعد|تعتبر|يعتبر)")}))`, "gu"), to: "" });

const ARABIC: Rule[] = [
  { sign: "leftover", lang: "ar", re: new RegExp(`${START}(?:${loose("(?:بالتأكيد|بالطبع|سؤال رائع)")}\\s*!\\s*(?:${loose("إليك")} [^.!?؟:]*[.!?؟:]+)?|${loose("(?:كنموذج لغوي|بصفتي نموذج|آمل أن يكون هذا|أتمنى أن يكون هذا)")}[^.!?؟]*[.!?؟]*|${loose("إليك (?:نص|مقال|ملخص|نسخة)")}[^.!?؟:]*:)\\s*`, "gu"), to: "" },
  { sign: "leftover", lang: "ar", re: new RegExp(`${START}${loose("(?:لا تتردد في|هل ترغب في أن)")}`, "gu") },
  arOpener("conclusion", "(?:في الختام|ختاما|في الخلاصة|في النهاية|باختصار|خلاصة القول|في المجمل|بشكل عام|إجمالا)"),
  arOpener("transition", "(?:علاوة على ذلك|بالإضافة إلى ذلك|إضافة إلى ذلك|فضلا عن ذلك|زيادة على ذلك|في هذا السياق|في هذا الصدد|على صعيد آخر)"),
  ar("transition", "(?:من هذا المنطلق|بناء على ذلك|بناء على ما سبق|نتيجة لذلك|في ضوء ذلك)(?=[،,])", "لذلك"),
  // إنّ takes the same case as أنّ, so the words after it stay correct.
  ar("transition", "(?:من الجدير بالذكر|الجدير بالذكر|تجدر الإشارة إلى|يجدر الذكر|من المهم (?:أن نلاحظ|ملاحظة|الإشارة إلى)|من الضروري الإشارة إلى|لا بد من الإشارة إلى|مما لا شك فيه) أن(ه|ها|هم|نا)?", (suffix) => `\u2060إن${suffix ?? ""}`),

  arOpener("cliche", "(?:في عالمنا (?:اليوم|المعاصر|الحديث|المتسارع)|في عالم اليوم(?: المتسارع| الرقمي| سريع التغير)?|في عصرنا (?:الحالي|الحديث|الرقمي)|في العصر (?:الحالي|الحديث|الرقمي)|في ظل (?:التطور|التطورات|التغيرات)(?: [\\u0600-\\u06FF]+){0,3})"),
  ar("cliche", "(ي|ت)لعب((?: [\\u0600-\\u06FF]+){0,3}) دورا (?:محوريا|حاسما|حيويا|هاما|مهما|بارزا|أساسيا|كبيرا|رئيسيا|جوهريا) في", (person, subject) => `${person}ؤثر${subject ?? ""} في`),
  ar("cliche", "(ي|ت)عد حجر الزاوية (?:في|ل)", (person) => `${person}عد أساس`),
  ar("cliche", "نقلة نوعية|ثورة حقيقية|سلاح ذو حدين|(?:ي|ت)فتح آفاقا جديدة|آفاق جديدة|حجر الزاوية|بوابة نحو المستقبل|رحلة مليئة|لا غنى عنه|لا غنى عنها|أكثر من أي وقت مضى|إطلاق العنان|الغوص في أعماق|نسيج غني"),
  ar("inflated", "بشكل كبير", "كثيرًا"),
  ar("inflated", "بشكل (?:فعال|فاعل)", "بفعالية"),
  ar("inflated", "بشكل سلس", "بسهولة"),
  ar("inflated", "بشكل ملحوظ", "بوضوح"),
  ar("inflated", "بشكل مستمر", "باستمرار"),
  ar("inflated", "بشكل سريع", "بسرعة"),
  ar("inflated", "(?:مجموعة (?:واسعة|متنوعة|كبيرة)|طيف واسع|باقة متنوعة) من", "العديد من"),
  ar("inflated", "وذلك من أجل|ذلك من أجل", "من أجل"),
  ar("inflated", "على الرغم من حقيقة أن", "رغم أن"),
  ar("inflated", "(?:ي|ت)قوم ب[\\u0600-\\u06FF]{3,}|(?:ي|ت)تم [\\u0600-\\u06FF]{4,}"),
  ar("contrast", "(?:ليس|ليست|لا يقتصر|لا تقتصر|لم يعد)(?: [\\u0600-\\u06FF]+){0,4}(?: فقط| فحسب| مجرد)?(?: [\\u0600-\\u06FF]+){0,10}[،,]? (?:بل|ولكن)(?: أيضا| يتعداه| تتعداه| يمتد| تمتد| إنه| إنها| هو| هي)"),
  ar("vague", "(?:تشير|أظهرت|تظهر|تؤكد|أثبتت) (?:العديد من )?(?:الدراسات|الأبحاث|التقارير|دراسات|أبحاث)(?: الحديثة)?|(?:يرى|يؤكد|يعتقد|يتفق) (?:العديد من |الكثير من )?(?:الخبراء|المختصون|الباحثون)"),
];

export const RULES = [...ENGLISH, ...ARABIC];
