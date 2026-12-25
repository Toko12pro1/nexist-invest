import { Fragment } from "react";

type SplitWordsProps = {
  text: string;
  /** Delay before the first word (ms). */
  startMs?: number;
  /** Delay added per word (ms). */
  stepMs?: number;
  /** Words after this index share the last delay, so long translations stay quick. */
  maxSteps?: number;
};

/**
 * Lets a headline settle in word by word, which reads as line by line without
 * measuring lines. Pure CSS (`animate-nx-rise`): the words end visible even if
 * JavaScript never runs. Splits on ordinary spaces only, so French non-breaking
 * spaces (before ? ! : and inside numbers) keep their words together.
 */
export default function SplitWords({ text, startMs = 0, stepMs = 30, maxSteps = 14 }: SplitWordsProps) {
  const words = text.split(/ +/).filter((word: string) => word.length > 0);

  return (
    <>
      {words.map((word: string, i: number) => (
        <Fragment key={i}>
          {i > 0 && " "}
          <span className="inline-block animate-nx-rise" style={{ animationDelay: `${startMs + Math.min(i, maxSteps) * stepMs}ms` }}>
            {word}
          </span>
        </Fragment>
      ))}
    </>
  );
}
