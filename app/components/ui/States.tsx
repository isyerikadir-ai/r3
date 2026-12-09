import type { ReactNode } from "react";
import { FolderOpen, Loader2 } from "lucide-react";
import { Alert } from "./Alert";

export function LoadingState({ label = "Yükleniyor..." }: { label?: string }) {
  return (
    <div
      role="status"
      className="flex flex-col items-center justify-center gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] py-12 px-4 text-center"
    >
      <Loader2 className="w-6 h-6 animate-spin text-[var(--color-primary)]" aria-hidden="true" />
      <p className="text-sm text-[var(--color-text-muted)]">{label}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-[var(--color-border)] bg-[var(--color-surface)] py-12 px-6 text-center">
      <div className="w-10 h-10 rounded-full bg-[var(--color-surface-elevated)] border border-[var(--color-border)] flex items-center justify-center">
        <FolderOpen className="w-5 h-5 text-[var(--color-primary)]" aria-hidden="true" />
      </div>
      <div>
        <p className="text-sm font-semibold text-[var(--color-text)]">{title}</p>
        <p className="text-xs text-[var(--color-text-muted)] mt-1 max-w-md">{description}</p>
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

export function DemoBanner({ area = "Yerel Önizleme" }: { area?: string }) {
  return (
    <Alert variant="warning" title={`${area} — Örnek (Demo) Veri Modu`}>
      Bu ekranda gösterilen kayıtlar Aşama 1 arayüz tasarımı için örnek verilerdir. Gerçek üyelik, D1 veritabanı
      ve Shopier ödeme doğrulaması sonraki aşamalarda bağlanacaktır.
    </Alert>
  );
}
