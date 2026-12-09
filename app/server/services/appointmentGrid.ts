// Türkiye (Europe/Istanbul) 2016'dan beri yıl boyu sabit UTC+03:00 kullanır.
export const ISTANBUL_OFFSET_MS = 3 * 60 * 60 * 1000;
export const LOCK_GRID_STEP_MIN = 30;
export const LOCK_GRID_STEP_MS = LOCK_GRID_STEP_MIN * 60_000;

export interface AvailabilityRuleLike {
  dayOfWeek: number;
  isOpen: boolean;
  startTimeTr: string | null;
  endTimeTr: string | null;
}

export function getIstanbulCalendarParts(utcMs: number) {
  const tr = new Date(utcMs + ISTANBUL_OFFSET_MS);
  const year = tr.getUTCFullYear();
  const month = String(tr.getUTCMonth() + 1).padStart(2, "0");
  const day = String(tr.getUTCDate()).padStart(2, "0");
  const hour = tr.getUTCHours();
  const minute = tr.getUTCMinutes();
  return {
    dayOfWeek: tr.getUTCDay(),
    dateYmd: `${year}-${month}-${day}`,
    timeHm: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
    minutesFromMidnight: hour * 60 + minute,
  };
}

export function parseHmMinutes(hm: string | null | undefined): number | null {
  if (!hm || !/^\d{2}:\d{2}$/.test(hm)) return null;
  const [h, m] = hm.split(":").map((n) => Number.parseInt(n, 10));
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export type SlotGridValidationResult =
  | { ok: true; endUtcMs: number; lockSlots: number[]; trStartHm: string }
  | {
      ok: false;
      reason: "past_slot" | "outside_hours" | "rule_unconfigured";
      message: string;
    };

/**
 * Randevu başlangıç UTC değerinin:
 * 1) Geçmiş olmadığını,
 * 2) Sunucudaki geçerli 30/60 dakikalık slot süresine sahip olduğunu,
 * 3) Milisaniye/saniye hilesi içermediğini (tam dakika başlangıcı),
 * 4) Europe/Istanbul çalışma günü başlangıcına göre 30 dakikalık sabit kilit grid'inde ve seçili slot adımında olduğunu
 * doğrular. Keyfî 21:15 veya mesai dışı UTC isteklerini veritabanına yazmadan önce reddeder.
 */
export function validateSlotOnServerGrid(input: {
  startUtcMs: number;
  durationMin: number;
  rule: AvailabilityRuleLike | null | undefined;
  nowMs: number;
}): SlotGridValidationResult {
  if (input.durationMin !== 30 && input.durationMin !== 60) {
    return {
      ok: false,
      reason: "rule_unconfigured",
      message: "Randevu slot süresi (30/60 dk) henüz karara bağlanmadığı için rezervasyon yapılamaz.",
    };
  }

  if (!Number.isSafeInteger(input.startUtcMs) || input.startUtcMs % 60_000 !== 0) {
    return {
      ok: false,
      reason: "outside_hours",
      message: "Geçersiz randevu zamanı: yalnızca sunucu tarafından üretilen slot başlangıçları seçilebilir.",
    };
  }

  if (input.startUtcMs <= input.nowMs) {
    return {
      ok: false,
      reason: "past_slot",
      message: "Geçmiş tarih veya saatlere randevu alınamaz.",
    };
  }

  const trStart = getIstanbulCalendarParts(input.startUtcMs);
  const endUtcMs = input.startUtcMs + input.durationMin * 60_000;
  const trEnd = getIstanbulCalendarParts(endUtcMs);

  const rule = input.rule;
  if (!rule || !rule.isOpen || !rule.startTimeTr || !rule.endTimeTr) {
    return {
      ok: false,
      reason: "outside_hours",
      message: "Seçilen gün destek randevularına açık değildir.",
    };
  }

  const openStartMin = parseHmMinutes(rule.startTimeTr);
  const openEndMin = parseHmMinutes(rule.endTimeTr);
  if (openStartMin === null || openEndMin === null || openEndMin <= openStartMin) {
    return {
      ok: false,
      reason: "outside_hours",
      message: "Seçilen gün için geçerli çalışma saatleri tanımlı değildir.",
    };
  }

  const endMins =
    trEnd.minutesFromMidnight === 0 && trEnd.dateYmd !== trStart.dateYmd
      ? 1440
      : trEnd.minutesFromMidnight;

  if (
    trEnd.dateYmd !== trStart.dateYmd &&
    !(trEnd.minutesFromMidnight === 0 && endMins === 1440)
  ) {
    return {
      ok: false,
      reason: "outside_hours",
      message: "Randevu aynı gün açık çalışma aralığı dışına taşamaz.",
    };
  }

  if (trStart.minutesFromMidnight < openStartMin || endMins > openEndMin) {
    return {
      ok: false,
      reason: "outside_hours",
      message: `Seçilen saat (${trStart.timeHm} TSİ) açık çalışma aralığı (${rule.startTimeTr}-${rule.endTimeTr} TSİ) dışındadır.`,
    };
  }

  const offsetFromOpen = trStart.minutesFromMidnight - openStartMin;
  if (offsetFromOpen % LOCK_GRID_STEP_MIN !== 0 || offsetFromOpen % input.durationMin !== 0) {
    return {
      ok: false,
      reason: "outside_hours",
      message: `Seçilen saat (${trStart.timeHm} TSİ) sunucunun sabit slot başlangıç ızgarasına uymamaktadır.`,
    };
  }

  const lockSlots: number[] = [];
  for (let t = input.startUtcMs; t < endUtcMs; t += LOCK_GRID_STEP_MS) {
    lockSlots.push(t);
  }

  return {
    ok: true,
    endUtcMs,
    lockSlots,
    trStartHm: trStart.timeHm,
  };
}
