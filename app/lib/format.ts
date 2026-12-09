/**
 * Türkiye (TRY / Europe/Istanbul) biçimlendirme yardımcıları.
 */
export function formatCurrencyTry(amountKurus: number | null | undefined): string {
  if (amountKurus === null || amountKurus === undefined) {
    return "Yönetici tarafından belirlenecek";
  }
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    minimumFractionDigits: 2,
  }).format(amountKurus / 100);
}

export function formatDateTimeIstanbul(isoUtc: string): string {
  return new Intl.DateTimeFormat("tr-TR", {
    timeZone: "Europe/Istanbul",
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(isoUtc));
}

export function formatMinutes(minutes: number): string {
  return `${minutes} dk`;
}
