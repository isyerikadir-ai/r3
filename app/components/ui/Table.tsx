import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export interface TableColumn<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  className?: string;
}

export function Table<T>({
  columns,
  data,
  rowKey,
  emptyFallback,
}: {
  columns: TableColumn<T>[];
  data: T[];
  rowKey: (row: T) => string;
  emptyFallback?: ReactNode;
}) {
  if (data.length === 0 && emptyFallback) {
    return <>{emptyFallback}</>;
  }

  return (
    <div className="w-full overflow-x-auto rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)]">
      <table className="w-full text-left border-collapse text-sm">
        <thead>
          <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-elevated)]">
            {columns.map((col) => (
              <th
                key={col.key}
                className={`px-4 py-3 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)] ${
                  col.className ?? ""
                }`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--color-border)]">
          {data.map((row) => (
            <tr key={rowKey(row)} className="hover:bg-[var(--color-surface-elevated)]/60 transition-colors">
              {columns.map((col) => (
                <td key={col.key} className={`px-4 py-3 text-xs text-[var(--color-text)] ${col.className ?? ""}`}>
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
}) {
  return (
    <nav aria-label="Sayfalama" className="flex items-center justify-between gap-3 pt-3 text-xs text-[var(--color-text-muted)]">
      <span>
        Sayfa <strong className="text-[var(--color-text)]">{page}</strong> / {totalPages}
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed hover:border-[var(--color-primary)]"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span>Önceki</span>
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed hover:border-[var(--color-primary)]"
        >
          <span>Sonraki</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </nav>
  );
}
