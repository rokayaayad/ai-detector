export type Lang = "en" | "ar";
export type Kind = "h1" | "h2" | "h3" | "p" | "bullet" | "number";

/** One paragraph, heading or list item. Before and after keep the same blocks in the same order. */
export interface Block { kind: Kind; text: string }
export interface Sentence { block: number; start: number; end: number; text: string; words: string[]; lang: Lang }

const ARABIC = /[\u0600-\u06FF]/g;

export function langOf(text: string): Lang {
  const arabic = text.match(ARABIC)?.length ?? 0;
  const latin = text.match(/[A-Za-z]/g)?.length ?? 0;
  return arabic > latin ? "ar" : "en";
}

export const wordsOf = (text: string) => text.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’-]*/gu) ?? [];

/** Pasted text, one block per line. Markdown markers become structure instead of stray symbols. */
export function parseText(input: string): Block[] {
  return input.replace(/\r\n?/g, "\n").split("\n").flatMap((raw): Block[] => {
    const line = raw.trim();
    if (!line || /^([-*_]\s*){3,}$/.test(line)) return [];
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) return [{ kind: `h${Math.min(3, heading[1].length)}` as Kind, text: plain(heading[2]) }];
    const bullet = /^[-*•▪]\s+(.*)$/.exec(line);
    if (bullet) return [{ kind: "bullet", text: plain(bullet[1]) }];
    const number = /^[\d٠-٩]{1,2}[.)]\s+(.*)$/.exec(line);
    if (number) return [{ kind: "number", text: plain(number[1]) }];
    return [{ kind: "p", text: plain(line) }];
  });
}

const plain = (text: string) => text.replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, "$2").trim();

const ABBREVIATION = /(?:^|[\s(])(?:Mr|Mrs|Ms|Dr|Prof|St|vs|etc|e\.g|i\.e|cf|al|Fig|No|Vol|pp?|Inc|Ltd|Co|U\.S|U\.K|[A-Z])\.$/;

export function sentencesOf(blocks: Block[]): Sentence[] {
  const out: Sentence[] = [];
  blocks.forEach(({ text, kind }, block) => {
    // A heading or label is not a sentence, so it says nothing about rhythm or phrasing.
    if (/^h/.test(kind)) return;
    const push = (from: number, to: number) => {
      const raw = text.slice(from, to);
      const start = from + raw.length - raw.trimStart().length;
      const body = raw.trim();
      if (body) out.push({ block, start, end: start + body.length, text: body, words: wordsOf(body), lang: langOf(body) });
    };
    let from = 0;
    for (const stop of text.matchAll(/[.!?؟…]+["'”’»)\]]*(?=\s|$)/g)) {
      const end = stop.index + stop[0].length;
      if (stop[0] === "." && end < text.length && ABBREVIATION.test(text.slice(from, end))) continue;
      push(from, end);
      from = end;
    }
    push(from, text.length);
  });
  return out;
}
