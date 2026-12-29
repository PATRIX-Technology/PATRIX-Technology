export interface AccordionItem {
  question: string;
  answer: string;
}

/**
 * Plain <details>/<summary> accordion -- no client JS, no extra
 * dependency, and the browser's own disclosure semantics give us
 * keyboard operability and screen-reader state for free. Each item
 * opens independently (no "name" grouping), matching how an FAQ list is
 * actually used -- a visitor opens several questions at once, not one
 * at a time like a radio-style accordion.
 */
export function Accordion({ items }: { items: AccordionItem[] }) {
  return (
    <div className="divide-y divide-[rgb(var(--color-border))] rounded-xl2 border border-[rgb(var(--color-border))] bg-[rgb(var(--color-surface-raised))]">
      {items.map((item) => (
        <details key={item.question} className="group p-4 open:pb-4 md:p-5">
          <summary className="focus-ring flex cursor-pointer list-none items-center justify-between gap-4 font-display text-sm text-ink-900 md:text-base">
            {item.question}
            <svg
              viewBox="0 0 20 20"
              width="18"
              height="18"
              fill="none"
              aria-hidden="true"
              className="shrink-0 text-ink-400 transition-transform group-open:rotate-180"
            >
              <path
                d="M5 7.5 10 12.5 15 7.5"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </summary>
          <p className="mt-3 text-sm leading-relaxed text-ink-600">{item.answer}</p>
        </details>
      ))}
    </div>
  );
}
