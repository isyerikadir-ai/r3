import type { ReactNode } from "react";
import { AlertCircle, CheckCircle2, Info, TriangleAlert } from "lucide-react";

export type AlertVariant = "info" | "success" | "warning" | "danger";

const ALERT_STYLES: Record<AlertVariant, { wrap: string; Icon: typeof Info }> = {
  info: {
    wrap: "bg-[#111827] border-[#1E3A5F] text-[#E2E8F0]",
    Icon: Info,
  },
  success: {
    wrap: "bg-[#0B2214] border-[#166534] text-[#DCFCE7]",
    Icon: CheckCircle2,
  },
  warning: {
    wrap: "bg-[#221A05] border-[#854D0E] text-[#FEF3C7]",
    Icon: TriangleAlert,
  },
  danger: {
    wrap: "bg-[#240D10] border-[#991B1B] text-[#FEE2E2]",
    Icon: AlertCircle,
  },
};

export function Alert({
  variant = "info",
  title,
  children,
  className = "",
}: {
  variant?: AlertVariant;
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  const { wrap, Icon } = ALERT_STYLES[variant];
  return (
    <div role="alert" className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-sm ${wrap} ${className}`}>
      <Icon className="w-4 h-4 mt-0.5 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
      <div className="min-w-0">
        {title && <div className="font-semibold mb-0.5">{title}</div>}
        <div className="text-xs leading-relaxed opacity-90">{children}</div>
      </div>
    </div>
  );
}
