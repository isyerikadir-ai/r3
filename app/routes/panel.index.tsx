import { Link, useOutletContext } from "react-router";
import { Calendar, Clock, CreditCard, Globe, Headphones, Shield, User } from "lucide-react";
import { Alert, Badge, Card, CardBody, CardHeader } from "~/components/ui";
import { formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import type { AuthenticatedContext } from "~/server/auth/session";

export function meta() {
  return buildPageMeta({
    title: "Müşteri Paneli — Genel Bakış",
    description: "POK müşteri paneli genel bakış ekranı.",
    path: "/panel",
    noIndex: true,
  });
}

export default function PanelOverviewPage() {
  const ctx = useOutletContext<AuthenticatedContext>();
  const customerCode = ctx.customer?.customerCode ?? "Atanıyor";
  const registeredAt = formatDateTimeIstanbul(new Date(ctx.user.createdAt).toISOString());

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card>
          <CardBody className="space-y-1">
            <div className="text-xs text-[var(--color-text-muted)]">Müşteri Numarası</div>
            <div className="text-2xl font-mono font-bold text-[var(--color-primary)]">
              {customerCode}
            </div>
            <div className="text-xs text-[var(--color-text-muted)]">{ctx.user.name}</div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-1">
            <div className="flex items-center justify-between text-xs text-[var(--color-text-muted)]">
              <span>Hesap Durumu</span>
              <User className="w-4 h-4 text-[var(--color-primary)]" />
            </div>
            <div className="pt-1">
              <Badge variant="success">Aktif (Doğrulanmış)</Badge>
            </div>
            <div className="text-xs text-[var(--color-text-muted)] pt-1 truncate">{ctx.user.email}</div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-1">
            <div className="flex items-center justify-between text-xs text-[var(--color-text-muted)]">
              <span>Kayıt Tarihi (TSİ)</span>
              <Calendar className="w-4 h-4 text-[var(--color-primary)]" />
            </div>
            <div className="text-sm font-semibold pt-1">{registeredAt}</div>
            <div className="text-xs text-[var(--color-text-muted)]">Rol: {ctx.user.role}</div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-1">
            <div className="flex items-center justify-between text-xs text-[var(--color-text-muted)]">
              <span>Destek &amp; Ödeme Modülleri</span>
              <Clock className="w-4 h-4 text-[var(--color-primary)]" />
            </div>
            <div className="text-sm font-semibold pt-1">Hazırlık Aşamasında</div>
            <div className="text-xs text-[var(--color-text-muted)]">
              Aşama 5–6 entegrasyonu bekleniyor
            </div>
          </CardBody>
        </Card>
      </div>

      <Alert variant="info" title="Üyelik ve Hesap Sistemi Aktif">
        Müşteri hesabınız kalıcı veritabanı ve sunucu oturumuyla korunmaktadır. Sipariş, Shopier
        ödeme, web proje briefi, randevu ve 120 dakika destek takibi sonraki aşamalarda bu panele
        bağlanacaktır (sahte sipariş/dakika verisi gösterilmez).
      </Alert>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader title="Hesap Bilgileriniz" />
          <CardBody className="space-y-3 text-sm">
            <div className="flex justify-between gap-4 border-b border-[var(--color-border)] pb-2">
              <span className="text-[var(--color-text-muted)]">Müşteri Numarası</span>
              <span className="font-mono font-semibold text-[var(--color-primary)]">{customerCode}</span>
            </div>
            <div className="flex justify-between gap-4 border-b border-[var(--color-border)] pb-2">
              <span className="text-[var(--color-text-muted)]">Ad Soyad</span>
              <span>{ctx.user.name}</span>
            </div>
            <div className="flex justify-between gap-4 border-b border-[var(--color-border)] pb-2">
              <span className="text-[var(--color-text-muted)]">E-posta</span>
              <span>{ctx.user.email}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[var(--color-text-muted)]">Kayıt Tarihi</span>
              <span>{registeredAt}</span>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Kullanılabilir Hesap İşlemleri" />
          <CardBody className="space-y-2.5 text-sm">
            <Link
              to="/panel/profil"
              className="flex items-center gap-2.5 p-3 rounded-lg border border-[var(--color-border)] hover:border-[var(--color-primary)] bg-[var(--color-surface-elevated)]"
            >
              <User className="w-4 h-4 text-[var(--color-primary)]" />
              <span>Profil Bilgilerini Düzenle &amp; E-posta Değiştir</span>
            </Link>
            <Link
              to="/panel/guvenlik"
              className="flex items-center gap-2.5 p-3 rounded-lg border border-[var(--color-border)] hover:border-[var(--color-primary)] bg-[var(--color-surface-elevated)]"
            >
              <Shield className="w-4 h-4 text-[var(--color-primary)]" />
              <span>Şifre Değiştir &amp; Tüm Oturumları Yönet</span>
            </Link>
            <Link
              to="/panel/siparisler"
              className="flex items-center gap-2.5 p-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)] text-[var(--color-text-muted)]"
            >
              <CreditCard className="w-4 h-4" />
              <span>Siparişler ve Ödemeler (Aşama 5&apos;te açılacak)</span>
            </Link>
            <Link
              to="/panel/destek"
              className="flex items-center gap-2.5 p-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)] text-[var(--color-text-muted)]"
            >
              <Headphones className="w-4 h-4" />
              <span>Destek &amp; Randevular (Aşama 6&apos;da açılacak)</span>
            </Link>
            <Link
              to="/panel/projeler"
              className="flex items-center gap-2.5 p-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)] text-[var(--color-text-muted)]"
            >
              <Globe className="w-4 h-4" />
              <span>Web Tasarım Projeleri (Aşama 5–6&apos;da açılacak)</span>
            </Link>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
