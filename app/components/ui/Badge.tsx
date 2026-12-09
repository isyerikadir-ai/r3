import type { ReactNode } from "react";

export type BadgeVariant = "neutral" | "brand" | "success" | "warning" | "danger" | "info";

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  neutral: "bg-[var(--color-surface-elevated)] text-[var(--color-text-muted)] border-[var(--color-border)]",
  brand: "bg-[#2B2400] text-[var(--color-primary)] border-[#665500]",
  success: "bg-[#0B2917] text-[#4ADE80] border-[#166534]",
  warning: "bg-[#2B1F05] text-[#FBBF24] border-[#854D0E]",
  danger: "bg-[#2C1012] text-[#F87171] border-[#991B1B]",
  info: "bg-[#0D2230] text-[#38BDF8] border-[#075985]",
};

export function Badge({
  variant = "neutral",
  children,
  className = "",
}: {
  variant?: BadgeVariant;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${BADGE_CLASSES[variant]} ${className}`}
    >
      {children}
    </span>
  );
}
