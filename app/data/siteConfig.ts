/**
 * Merkezi site yapılandırması.
 * Henüz netleşmemiş şirket künyesi, telefon, adres, WhatsApp hattı ve Shopier
 * ürün bağlantıları burada null/yapılandırma alanı olarak tutulur; uydurma veri yazılmaz.
 */
export interface SiteConfig {
  brandName: string;
  domain: string;
  timezone: string;
  currency: string;
  contact: {
    whatsappBusinessUrl: string | null;
    supportPortalPath: string;
    legalEntityConfigured: boolean;
    companyTitleNote: string;
    addressNote: string;
    phoneNote: string;
  };
  shopier: {
    configured: boolean;
    statusLabel: string;
  };
}

export const SITE_CONFIG: SiteConfig = {
  brandName: "POK",
  domain: "https://pok.com.tr",
  timezone: "Europe/Istanbul",
  currency: "TRY",
  contact: {
    whatsappBusinessUrl: null,
    supportPortalPath: "/panel/destek",
    legalEntityConfigured: false,
    companyTitleNote: "Ticari unvan / vergi bilgileri şirket kuruluşu sonrası yönetici panelinden tanımlanacaktır.",
    addressNote: "Açık adres bilgisi hukuki onay sonrası bu alana eklenecektir.",
    phoneNote: "Kurumsal iletişim numarası / WhatsApp Business hattı yapılandırma aşamasındadır.",
  },
  shopier: {
    configured: false,
    statusLabel: "Shopier ürün bağlantıları Aşama 5 entegrasyonunda yönetici panelinden bağlanacaktır.",
  },
};
