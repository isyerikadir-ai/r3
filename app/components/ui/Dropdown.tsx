import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

export interface DropdownItem {
  id: string;
  label: string;
  onClick: () => void;
  danger?: boolean;
}

export function Dropdown({
  label,
  items,
  icon,
}: {
  label: string;
  items: DropdownItem[];
  icon?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  return (
    <div ref={rootRef} className="relative inline-block text-left">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)] text-xs font-medium text-[var(--color-text)] hover:border-[var(--color-primary)] cursor-pointer"
      >
        {icon}
        <span>{label}</span>
        <ChevronDown className="w-3.5 h-3.5 text-[var(--color-text-muted)]" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-1.5 w-48 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] py-1 z-40 shadow-lg"
        >
          {items.map((item) => (
            <button
              key={item.id}
              role="menuitem"
              type="button"
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
              className={`w-full text-left px-3.5 py-2 text-xs transition-colors cursor-pointer ${
                item.danger
                  ? "text-[#F87171] hover:bg-[#2C1012]"
                  : "text-[var(--color-text)] hover:bg-[var(--color-surface-elevated)] hover:text-[var(--color-primary)]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
