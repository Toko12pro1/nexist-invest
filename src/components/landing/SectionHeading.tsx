import type { ReactNode } from "react";
import Reveal from "@/components/motion/Reveal";

type SectionHeadingProps = {
  id: string;
  numeral: string;
  eyebrow: string;
  title: ReactNode;
  intro?: ReactNode;
  align?: "left" | "center";
  tone?: "light" | "dark";
};

export default function SectionHeading({ id, numeral, eyebrow, title, intro, align = "left", tone = "light" }: SectionHeadingProps) {
  const centered = align === "center";
  const dark = tone === "dark";

  return (
    <Reveal className={centered ? "mx-auto max-w-2xl text-center" : "max-w-2xl"}>
      <p className={`flex items-center gap-3 ${centered ? "justify-center" : ""}`}>
        <span className={`font-display text-sm font-semibold ${dark ? "text-metal-300" : "text-metal-500"}`} aria-hidden="true">
          {numeral}
        </span>
        <span className={`h-px w-8 ${dark ? "bg-metal-600" : "bg-metal-300"}`} aria-hidden="true" />
        <span className={dark ? "l-eyebrow text-emerald-300" : "l-eyebrow"}>{eyebrow}</span>
      </p>
      <h2
        id={id}
        className={`mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-4xl lg:text-[2.75rem] lg:leading-[1.1] ${
          dark ? "text-white" : "text-metal-900"
        }`}
      >
        {title}
      </h2>
      {intro && (
        <p className={`mt-5 text-base leading-relaxed text-pretty sm:text-lg ${dark ? "text-metal-200" : "text-metal-600"}`}>{intro}</p>
      )}
    </Reveal>
  );
}
