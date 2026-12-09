import type { PokOrderMatchStatus, PokOrderStatus, ProjectStatus } from "~/server/db/schema";

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  brief_pending: "Brief Bekleniyor",
  reviewing: "İnceleniyor",
  designing: "Tasarım Hazırlanıyor",
  preview_ready: "Önizleme Hazır",
  revision_pending: "Revizyon Bekleniyor",
  revision_in_progress: "Revizyon Yapılıyor",
  approval_pending: "Onay Bekleniyor",
  published: "Yayına Alındı",
  delivered: "Teslim Edildi",
  cancelled: "İptal Edildi",
};

export const ORDER_STATUS_LABELS: Record<PokOrderStatus, string> = {
  pending_payment: "Ödeme Bekleniyor",
  awaiting_verification: "Doğrulama Bekleniyor",
  paid: "Ödendi",
  payment_failed: "Ödeme Başarısız",
  cancelled: "İptal Edildi",
  review_required: "Yönetici İncelemesi Gerekli",
  refund_pending: "İade Beklemede",
  partially_refunded: "Kısmi İade Edildi",
  refunded: "İade Edildi",
};

export const ORDER_MATCH_STATUS_LABELS: Record<PokOrderMatchStatus, string> = {
  unmatched: "Eşleşmedi",
  auto_matched: "Otomatik Eşleşti",
  review_required: "İnceleme Gerekli",
  manual_matched: "Manuel Eşleştirildi",
};

export const ORDER_STATUS_EXPLANATIONS: Record<PokOrderStatus, string> = {
  pending_payment:
    "Siparişiniz oluşturuldu. Shopier ödeme sayfasından ödemenizi tamamlamanız bekleniyor; ödeme sayfasındaki Sipariş Notu alanına POK sipariş numaranızı yazmanız eşleştirmeyi hızlandırır.",
  awaiting_verification:
    "Ödeme sayfasından dönüş yaptınız. Sunucularımız Shopier webhook ve REST API doğrulamasını beklemektedir; tarayıcı dönüşü tek başına ödeme onayı değildir.",
  paid: "Ödemeniz Shopier üzerinden sunucu tarafında doğrulandı ve hizmet haklarınız hesabınıza tanımlandı.",
  payment_failed: "Ödeme işlemi doğrulanamadı veya başarısız oldu.",
  cancelled: "Sipariş ödeme tamamlanmadan iptal edildi.",
  review_required:
    "Ödeme bildirimi alındı ancak benzersiz sipariş referansı veya tutar/hesap eşleşmesi otomatik onaylanamadı. Ekibimiz Shopier kaydını manuel olarak doğrulamaktadır.",
  refund_pending: "Shopier üzerinden iade talebi başlatıldı ve sonuçlanması bekleniyor.",
  partially_refunded: "Sipariş için kısmi iade işlemi tamamlandı.",
  refunded: "Sipariş tutarı Shopier üzerinden tamamen iade edildi.",
};
