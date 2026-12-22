# AI Slop Detector & Improver

Audits a web page for the habits of generated design (purple gradients, emoji icons, hype copy, uneven spacing and about 25 more), gives it a slop score from 0 to 100%, and writes a cleaned-up version to compare side by side. It does the same for writing: paste English or Arabic text, or open a Word file.

## Run it

Needs Node 20.19 or newer.

```bash
npm install
npm run dev                      # http://localhost:5173

npm run build && npm start       # http://localhost:4173, or set PORT
```

## What you can give it

| Input | How it is read | What you get back |
| --- | --- | --- |
| Address | The server fetches the page and its stylesheets. Pages that build themselves with JavaScript are opened in Chromium, if one is installed | The page's own code, rewritten |
| HTML, CSS, Tailwind or simple JSX | Parsed in the browser | The same code, rewritten. Fragments stay fragments |
| Screenshot | Color analysis and OCR in the browser. The image is never uploaded | A new page built from the text that could be read |
| Word / Text | A `.docx` file or pasted text, in English or Arabic, read in the browser. It is never uploaded | The same text, rewritten, to copy or download as `.docx` |

Set `CHROMIUM_PATH` if Chromium or Chrome is not in a usual place.

## How it works

The method is [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky, installed as a Claude Code skill in `.claude/skills/unslop`. The app turns it into fixed rules. No AI model is called, so the same page always gets the same result.

1. **Audit.** `src/engine/audit.ts` looks for each sign in `signs.ts` in the CSS, the Tailwind classes and the text. Rules that match nothing on the page are ignored.
2. **Score.** Each sign has a weight, and repeats count for less each time. Under 12% is none, under 45% is light, and the rest is heavy. The weights are this app's own.
3. **Direction.** `direction.ts` picks a palette and typefaces from the words on the page. You can pick another. Pages with light slop keep their own look.
4. **Passes.** `improve.ts` runs spacing, color, icons, copy, type, layout, details and motion. Each can be switched off.
5. **Check.** `verify.ts` renders the result and fixes text that lost contrast. The result is then scored by the same audit.

Claims with no source, such as "Loved by 10,000+ teams", are removed and listed under "Left for you", along with anything else that needs your facts.

### Text

`src/text` works the same way, with its own signs for writing. `rules.ts` holds the phrases for each language: robotic transitions, clichés, inflated words, chatbot leftovers and unnamed sources. `audit.ts` adds what only shows across sentences: even length, repeated openings, repeated phrases and lists of three. The score is measured per sentence, so length alone does not raise it.

`improve.ts` swaps or removes phrases only where the sentence stays correct. The rest is marked and listed under "Left for you". It never adds facts.

## Limits

- The score counts known habits. It does not prove that AI made a page.
- The text score does not prove who wrote something. People use these phrases too, and an edited AI text can score 0%.
- Text rewriting uses fixed rules, not a language model. It clears stock phrases but does not rethink an argument, so read the result before you use it.
- New Word files keep text, headings and lists. Images, table layout, bold, colors and nested list levels are lost.
- Copy rules for pages are for English. Other languages get the visual passes only.
- Rules can remove hype but cannot write a specific headline or draw a product visual.
- From a screenshot, photos, charts and icons are lost, and emoji, motion and font weight are not scored.
- Improved pages load their typefaces from Google Fonts.

## Hosting it

The Word / Text, Code and Screenshot tabs run in the browser, so any static host will do. On Vercel, choose the Vite preset (build `npm run build`, output `dist`). The Address tab needs the Node server, so it does not work on a static host.

The server fetches addresses that visitors type. It refuses private and reserved networks, checks the address it actually connects to, rechecks every redirect, and limits time and size. It has no rate limit or login, so put one in front before opening it to the public. `ALLOW_PRIVATE_HOSTS=1` turns the network check off and is only for tests and local work.

Audited pages are shown in a sandboxed frame where scripts cannot run.

## Tests

```bash
npm test                                # engine, text, screenshot and server
npm run build && npm run test:e2e       # the app in Chromium
```

The browser tests need Chromium. If none is installed, run `npx playwright install chromium`.

## Credit

unslop is by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), licensed under [CC BY 4.0](.claude/skills/unslop/LICENSE). The list of signs, the fixes and the starting palette values here are adapted from it.
