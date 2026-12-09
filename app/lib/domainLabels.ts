import type { ProjectStatus } from "~/server/db/schema";

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  brief_pending: "Brief Bekleniyor",
  reviewing: "İncelemede",
  designing: "Tasarımda",
  preview_ready: "Önizleme Hazır",
  revision_pending: "Revizyon Bekleniyor",
  revision_in_progress: "Revizyon Yapılıyor",
  approval_pending: "Onay Bekleniyor",
  published: "Yayınlandı",
  delivered: "Teslim Edildi",
  cancelled: "İptal Edildi",
};
