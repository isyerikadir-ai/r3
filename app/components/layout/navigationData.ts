import {
  Activity,
  Briefcase,
  Calendar,
  Clock,
  CreditCard,
  FileCheck,
  FileText,
  FolderOpen,
  Globe,
  Headphones,
  LayoutDashboard,
  MessageSquare,
  Package,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Settings,
  Shield,
  ShieldAlert,
  ShoppingBag,
  Sliders,
  Timer,
  User,
  Users,
  Wrench,
  Bell,
} from "lucide-react";

export interface NavLinkItem {
  label: string;
  to: string;
  icon: typeof LayoutDashboard;
  group?: string;
}

export const PUBLIC_NAV_LINKS = [
  { label: "Ana Sayfa", to: "/" },
  { label: "Hizmetler", to: "/hizmetler" },
  { label: "Paketler", to: "/paketler" },
  { label: "Portföy", to: "/portfoy" },
  { label: "SSS", to: "/sikca-sorulan-sorular" },
  { label: "Hakkımızda", to: "/hakkimizda" },
  { label: "İletişim", to: "/iletisim" },
];

export const CUSTOMER_MENU_ITEMS: NavLinkItem[] = [
  { label: "Genel Bakış", to: "/panel", icon: LayoutDashboard },
  { label: "Profilim", to: "/panel/profil", icon: User },
  { label: "Siparişlerim", to: "/panel/siparisler", icon: ShoppingBag },
  { label: "Web Sitesi Projelerim", to: "/panel/projeler", icon: Globe },
  { label: "Yeni Web Sitesi Talebi", to: "/panel/projeler/yeni-talep", icon: PlusCircle },
  { label: "Destek Taleplerim", to: "/panel/destek", icon: Headphones },
  { label: "Yeni Destek Talebi", to: "/panel/destek/yeni", icon: MessageSquare },
  { label: "Randevularım", to: "/panel/randevular", icon: Calendar },
  { label: "Destek Paketim", to: "/panel/destek-paketi", icon: Package },
  { label: "Kalan Destek Sürem", to: "/panel/destek-suresi", icon: Timer },
  { label: "Ek Hizmet Satın Al", to: "/panel/ek-hizmetler", icon: Wrench },
  { label: "Ödeme Geçmişim", to: "/panel/odemeler", icon: CreditCard },
  { label: "Belgelerim", to: "/panel/belgeler", icon: FolderOpen },
  { label: "Hesap ve Güvenlik Ayarları", to: "/panel/guvenlik", icon: Shield },
];

export const ADMIN_MENU_ITEMS: NavLinkItem[] = [
  { label: "Genel Bakış", to: "/yonetim", icon: LayoutDashboard, group: "Özet" },
  { label: "Müşteriler", to: "/yonetim/musteriler", icon: Users, group: "Müşteri & Satış" },
  { label: "Siparişler", to: "/yonetim/siparisler", icon: ShoppingBag, group: "Müşteri & Satış" },
  { label: "Shopier Ödemeleri", to: "/yonetim/shopier-odemeleri", icon: CreditCard, group: "Müşteri & Satış" },
  { label: "Web Tasarım Projeleri", to: "/yonetim/projeler", icon: Globe, group: "Projeler" },
  { label: "Briefler", to: "/yonetim/briefler", icon: FileText, group: "Projeler" },
  { label: "Revizyonlar", to: "/yonetim/revizyonlar", icon: RefreshCw, group: "Projeler" },
  { label: "Destek Talepleri", to: "/yonetim/destek-talepleri", icon: Headphones, group: "Destek & Takvim" },
  { label: "WhatsApp Talepleri", to: "/yonetim/whatsapp-talepleri", icon: MessageSquare, group: "Destek & Takvim" },
  { label: "Randevu Takvimi", to: "/yonetim/randevular", icon: Calendar, group: "Destek & Takvim" },
  { label: "Çalışma Saatleri", to: "/yonetim/calisma-saatleri", icon: Clock, group: "Destek & Takvim" },
  { label: "Destek Paketleri", to: "/yonetim/destek-paketleri", icon: Package, group: "Paket & Süre" },
  { label: "Destek Dakikaları", to: "/yonetim/destek-dakikalari", icon: Timer, group: "Paket & Süre" },
  { label: "Ek Hizmetler", to: "/yonetim/ek-hizmetler", icon: Wrench, group: "Paket & Süre" },
  { label: "Abonelikler", to: "/yonetim/abonelikler", icon: Briefcase, group: "Finans & İade" },
  { label: "İptal ve İadeler", to: "/yonetim/iptal-iadeler", icon: RotateCcw, group: "Finans & İade" },
  { label: "Dosya Yönetimi", to: "/yonetim/dosyalar", icon: FolderOpen, group: "Sistem" },
  { label: "Bildirimler", to: "/yonetim/bildirimler", icon: Bell, group: "Sistem" },
  { label: "Kullanıcı Yetkileri", to: "/yonetim/yetkiler", icon: FileCheck, group: "Sistem" },
  { label: "Sistem Ayarları", to: "/yonetim/ayarlar", icon: Settings, group: "Sistem" },
  { label: "Güvenlik ve İşlem Kayıtları", to: "/yonetim/guvenlik-kayitlari", icon: ShieldAlert, group: "Sistem" },
];

export const ADMIN_TOOL_LINKS = [
  { label: "Hizmetler", to: "/hizmetler", icon: Sliders },
  { label: "Müşteri Paneli (Önizleme)", to: "/panel", icon: Activity },
];
