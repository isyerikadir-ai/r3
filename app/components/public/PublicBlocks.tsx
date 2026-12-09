import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { MockFaqItem } from "~/data/mock/pokData";

/**
 * Arama motorları için yapısal JSON-LD betiği yazar.
 */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  const safeJson = JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: safeJson }}
    />
  );
}

/**
 * Konsept portföy projeleri için hafif, sıfır-CLS SVG konsept önizleme bileşeni.
 */
export function ConceptPreviewGraphic({
  category,
  alt,
}: {
  category: string;
  alt: string;
}) {
  return (
    <div
      className="relative aspect-[16/9] w-full overflow-hidden rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] p-3 flex flex-col justify-between"
      role="img"
      aria-label={alt}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[var(--color-primary)]" />
          <span className="w-2 h-2 rounded-full bg-[#404040]" />
          <span className="w-2 h-2 rounded-full bg-[#404040]" />
        </div>
        <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--color-text-muted)]">
          {category}
        </span>
      </div>

      <div className="space-y-2 my-auto py-2">
        <div className="h-2.5 w-2/3 rounded bg-[var(--color-primary)]/90" />
        <div className="h-2 w-5/6 rounded bg-[#2A2A2A]" />
        <div className="grid grid-cols-3 gap-2 pt-2">
          <div className="h-8 rounded border border-[var(--color-border)] bg-[var(--color-surface)]" />
          <div className="h-8 rounded border border-[var(--color-border)] bg-[var(--color-surface)]" />
          <div className="h-8 rounded border border-[var(--color-primary)]/40 bg-[var(--color-surface-elevated)]" />
        </div>
      </div>

      <div className="flex items-center justify-between text-[10px] text-[var(--color-text-muted)]">
        <span>pok.com.tr konsept düzeni</span>
        <span className="text-[var(--color-primary)] font-mono">DEMO</span>
      </div>
    </div>
  );
}

/**
 * Erişilebilir akordeon SSS bileşeni.
 */
export function FaqAccordion({ items }: { items: MockFaqItem[] }) {
  const [openId, setOpenId] = useState<string | null>(items[0]?.id ?? null);

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const isOpen = openId === item.id;
        return (
          <div
            key={item.id}
            className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] overflow-hidden"
          >
            <h3 className="text-sm sm:text-base font-semibold">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`faq-panel-${item.id}`}
                onClick={() => setOpenId(isOpen ? null : item.id)}
                className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left hover:bg-[var(--color-surface-elevated)] transition-colors cursor-pointer"
              >
                <span className={isOpen ? "text-[var(--color-primary)]" : "text-[var(--color-text)]"}>
                  {item.q}
                </span>
                <ChevronDown
                  className={`w-4 h-4 shrink-0 text-[var(--color-primary)] transition-transform ${
                    isOpen ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
              </button>
            </h3>
            {isOpen && (
              <div
                id={`faq-panel-${item.id}`}
                className="px-5 pb-4 pt-1 text-sm text-[var(--color-text-muted)] leading-relaxed border-t border-[var(--color-border)]/60"
              >
                {item.a}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
