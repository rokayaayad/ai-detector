import type { Ref } from "react";
import type { Verdict } from "../engine/signs";
import { Ruler } from "./Ruler";

interface Props {
  title: string;
  score: number;
  verdict: Verdict;
  copy: Record<Verdict, { name: string; line: string }>;
  headingRef: Ref<HTMLHeadingElement>;
}

export function ScoreHeader({ title, score, verdict, copy, headingRef }: Props) {
  return (
    <div className="mt-6 grid grid-cols-1 items-end gap-x-12 gap-y-6 lg:grid-cols-2">
      <div>
        <h1 ref={headingRef} tabIndex={-1} className="outline-none">
          <span className="block text-ink-2">{title}</span>
          <span className="mt-1 flex items-baseline gap-4">
            <span data-testid="score" className="text-[72px] leading-none font-medium tracking-[-0.03em] tabular-nums">{score}%</span>
            <span className="text-xl font-medium">{copy[verdict].name}</span>
          </span>
        </h1>
        <p className="mt-4 max-w-[56ch] text-ink-2">{copy[verdict].line}</p>
      </div>
      <Ruler marks={[{ value: score, label: "Score" }]} />
    </div>
  );
}
