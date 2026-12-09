import type {
  AppointmentStatus,
  PokOrderMatchStatus,
  PokOrderStatus,
  ProjectStatus,
  PublicInquiryStatus,
  TicketStatus,
} from "~/server/db/schema";

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  open: "Açık",
  new: "Yeni",
  in_progress: "İşlemde",
  waiting_customer: "Müşteri Yanıtı Bekleniyor",
  waiting_support: "Destek Yanıtı Bekleniyor",
  resolved: "Çözüldü",
  closed: "Kapatıldı",
};

export const PUBLIC_INQUIRY_STATUS_LABELS: Record<PublicInquiryStatus, string> = {
  open: "Alındı (Açık)",
  in_progress: "İnceleniyor",
  waiting_guest: "Ziyaretçi Yanıtı Bekleniyor",
  resolved: "Yanıtlandı / Çözüldü",
  closed: "Kapatıldı",
};

export const TICKET_CATEGORY_LABELS: Record<string, string> = {
  web_design: "Web Sitesi Tasarımı",
  setup_dns_email: "Kurulum, DNS ve E-posta (IMAP/POP3/SMTP)",
  technical_support: "Uzaktan Teknik Destek (AnyDesk)",
  windows_macos_linux: "Windows / macOS / Linux Yazılım Sorunu",
  general_inquiry: "Genel Bilgi / Ön Soru",
};

export const TICKET_PRIORITY_LABELS: Record<string, string> = {
  low: "Düşük",
  normal: "Normal",
  high: "Yüksek",
  urgent: "Acil",
};

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  confirmed: "Onaylandı",
  pending: "Beklemede",
  in_progress: "Görüşme Devam Ediyor",
  completed: "Tamamlandı",
  cancelled_by_customer: "Müşteri Tarafından İptal",
  cancelled_by_admin: "Yönetici Tarafından İptal",
  no_show: "Katılım Sağlanmadı",
};

export const TURKISH_WEEKDAYS: Record<number, string> = {
  1: "Pazartesi",
  2: "Salı",
  3: "Çarşamba",
  4: "Perşembe",
  5: "Cuma",
  6: "Cumartesi",
  0: "Pazar",
};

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
