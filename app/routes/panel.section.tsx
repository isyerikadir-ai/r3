import { useState } from "react";
import { useLocation } from "react-router";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  DemoBanner,
  Dropdown,
  EmptyState,
  Input,
  Pagination,
  Select,
  Table,
  Textarea,
  useToast,
} from "~/components/ui";
import {
  MOCK_APPOINTMENTS,
  MOCK_CUSTOMER_ORDERS,
  MOCK_CUSTOMER_PROFILE,
  MOCK_CUSTOMER_PROJECTS,
  MOCK_PACKAGES,
  MOCK_SUPPORT_TICKETS,
} from "~/data/mock/pokData";
import { formatCurrencyTry, formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";

export function meta({ location }: { location: { pathname: string } }) {
  return buildPageMeta({
    title: "Müşteri Paneli",
    description: "POK müşteri paneli modülü.",
    path: location.pathname,
    noIndex: true,
  });
}

export default function PanelSectionPage() {
  const { pathname } = useLocation();
  const { pushToast } = useToast();
  const [page, setPage] = useState(1);

  if (pathname === "/panel/profil") {
    return (
      <div className="space-y-6">
        <DemoBanner area="Profilim" />
        <Card>
          <CardHeader title="Müşteri Bilgileri (Demo)" />
          <CardBody className="grid sm:grid-cols-2 gap-4">
            <Input id="p-code" label="Müşteri Numarası" value={MOCK_CUSTOMER_PROFILE.customerCode} readOnly />
            <Input id="p-name" label="Ad Soyad" defaultValue={MOCK_CUSTOMER_PROFILE.fullName} />
            <Input id="p-email" label="E-posta" defaultValue={MOCK_CUSTOMER_PROFILE.email} readOnly />
            <Input id="p-phone" label="Telefon" defaultValue={MOCK_CUSTOMER_PROFILE.phone} />
            <div className="sm:col-span-2">
              <Button onClick={() => pushToast({ type: "info", title: "Demo Güncelleme", description: "Profil kaydı Aşama 3'te bağlanacaktır." })}>
                Bilgileri Kaydet (Demo)
              </Button>
            </div>
          </CardBody>
        </Card>
      </div>
    );
  }

  if (pathname === "/panel/siparisler" || pathname === "/panel/odemeler") {
    return (
      <div className="space-y-6">
        <DemoBanner area={pathname === "/panel/odemeler" ? "Ödeme Geçmişim" : "Siparişlerim"} />
        <Card>
          <CardHeader title="Sipariş ve Shopier Ödeme Kayıtları (Demo)" />
          <CardBody>
            <Table
              rowKey={(r) => r.orderCode}
              data={MOCK_CUSTOMER_ORDERS}
              columns={[
                { key: "code", header: "Sipariş No", render: (r) => <span className="font-mono">{r.orderCode}</span> },
                { key: "name", header: "Hizmet", render: (r) => r.productName },
                { key: "amt", header: "Tutar", render: (r) => formatCurrencyTry(r.amountKurus) },
                { key: "pay", header: "Ödeme Durumu", render: (r) => <Badge variant="warning">{r.paymentStatus}</Badge> },
                { key: "date", header: "Tarih (TSİ)", render: (r) => formatDateTimeIstanbul(r.createdAtUtc) },
              ]}
            />
            <Pagination page={page} totalPages={1} onPageChange={setPage} />
          </CardBody>
        </Card>
      </div>
    );
  }

  if (pathname === "/panel/projeler") {
    return (
      <div className="space-y-6">
        <DemoBanner area="Web Sitesi Projelerim" />
        <Card>
          <CardHeader title="Web Tasarım Projeleri (Demo)" />
          <CardBody>
            <Table
              rowKey={(r) => r.projectCode}
              data={MOCK_CUSTOMER_PROJECTS}
              columns={[
                { key: "code", header: "Proje Kodu", render: (r) => <span className="font-mono">{r.projectCode}</span> },
                { key: "title", header: "Proje", render: (r) => r.title },
                { key: "st", header: "Durum", render: (r) => <Badge variant="info">{r.status}</Badge> },
                { key: "rev", header: "Revizyon", render: (r) => r.revisionQuota },
              ]}
            />
          </CardBody>
        </Card>
      </div>
    );
  }

  if (pathname === "/panel/destek") {
    return (
      <div className="space-y-6">
        <DemoBanner area="Destek Taleplerim" />
        <Card>
          <CardHeader
            title="Birleşik Destek Talepleri (Web + WhatsApp · Demo)"
            action={
              <Dropdown
                label="Kanal Filtresi"
                items={[
                  { id: "all", label: "Tümü (Demo)", onClick: () => {} },
                  { id: "panel", label: "Müşteri Paneli", onClick: () => {} },
                  { id: "wa", label: "WhatsApp Business", onClick: () => {} },
                ]}
              />
            }
          />
          <CardBody>
            <Table
              rowKey={(r) => r.ticketCode}
              data={MOCK_SUPPORT_TICKETS}
              columns={[
                { key: "code", header: "Talep No", render: (r) => <span className="font-mono">{r.ticketCode}</span> },
                { key: "src", header: "Kaynak", render: (r) => r.source },
                { key: "cat", header: "Kategori", render: (r) => r.category },
                { key: "sub", header: "Konu", render: (r) => r.subject },
                { key: "st", header: "Durum", render: (r) => <Badge variant="brand">{r.status}</Badge> },
                { key: "min", header: "Süre", render: (r) => `${r.minutesUsed} dk` },
              ]}
            />
          </CardBody>
        </Card>
      </div>
    );
  }

  if (pathname === "/panel/destek/yeni") {
    return (
      <div className="space-y-6">
        <DemoBanner area="Yeni Destek Talebi" />
        <Card>
          <CardHeader title="Yeni Destek Talebi Oluştur (Demo)" />
          <CardBody className="space-y-4">
            <Input id="t-sub" label="Konu" required placeholder="Sorunu kısaca özetleyin" />
            <Select
              id="t-cat"
              label="Kategori"
              options={[
                { value: "web", label: "Web sitesi" },
                { value: "windows", label: "Windows" },
                { value: "macos", label: "macOS" },
                { value: "linux", label: "Linux" },
                { value: "mail", label: "Kurumsal e-posta" },
                { value: "mobile_mail", label: "Telefon e-posta kurulumu" },
                { value: "dns", label: "Alan adı / DNS / Hosting / SSL" },
                { value: "other", label: "Diğer" },
              ]}
            />
            <Textarea id="t-desc" label="Açıklama" required placeholder="Karşılaştığınız durumu detaylandırın..." />
            <Button onClick={() => pushToast({ type: "info", title: "Demo Talep", description: "Talep numarası (T-2026-xxxxxx) Aşama 6'da üretilecektir." })}>
              Talebi Gönder (Demo)
            </Button>
          </CardBody>
        </Card>
      </div>
    );
  }

  if (pathname === "/panel/randevular") {
    return (
      <div className="space-y-6">
        <DemoBanner area="Randevularım" />
        <Alert variant="info" title="Türkiye Saati (Europe/Istanbul) ve AnyDesk">
          Randevu takvimi Türkiye saatine göre sunulur. Uzaktan bağlantı yalnızca AnyDesk üzerinden ve sizin
          açık onayınızla kurulur.
        </Alert>
        <Card>
          <CardHeader title="Randevularım (Demo)" />
          <CardBody>
            <Table
              rowKey={(r) => r.id}
              data={MOCK_APPOINTMENTS}
              columns={[
                { key: "t", header: "Talep", render: (r) => <span className="font-mono">{r.ticketCode}</span> },
                { key: "date", header: "Randevu Saati (TSİ)", render: (r) => formatDateTimeIstanbul(r.startUtc) },
                { key: "dur", header: "Süre", render: (r) => `${r.durationMin} dk` },
                { key: "ch", header: "Araç", render: (r) => r.channel },
                { key: "st", header: "Durum", render: (r) => <Badge variant="success">{r.status}</Badge> },
              ]}
            />
          </CardBody>
        </Card>
      </div>
    );
  }

  if (pathname === "/panel/destek-paketi" || pathname === "/panel/destek-suresi") {
    return (
      <div className="space-y-6">
        <DemoBanner area="Destek Paketi ve Kalan Süre" />
        <div className="grid sm:grid-cols-3 gap-4">
          <Card>
            <CardBody>
              <div className="text-xs text-[var(--color-text-muted)]">Aylık Hak</div>
              <div className="text-2xl font-bold mt-1">{MOCK_CUSTOMER_PROFILE.totalMinutes} dk</div>
            </CardBody>
          </Card>
          <Card>
            <CardBody>
              <div className="text-xs text-[var(--color-text-muted)]">Kullanılan (Demo)</div>
              <div className="text-2xl font-bold mt-1">{MOCK_CUSTOMER_PROFILE.usedMinutes} dk</div>
            </CardBody>
          </Card>
          <Card>
            <CardBody>
              <div className="text-xs text-[var(--color-text-muted)]">Kalan Süre (Demo)</div>
              <div className="text-2xl font-bold text-[var(--color-primary)] mt-1">
                {MOCK_CUSTOMER_PROFILE.remainingMinutes} dk
              </div>
            </CardBody>
          </Card>
        </div>
      </div>
    );
  }

  if (pathname === "/panel/ek-hizmetler") {
    return (
      <div className="space-y-6">
        <DemoBanner area="Ek Hizmet Satın Al" />
        <div className="grid md:grid-cols-2 gap-4">
          {MOCK_PACKAGES.map((pkg) => (
            <Card key={pkg.slug}>
              <CardBody className="space-y-2">
                <h3 className="font-bold">{pkg.name}</h3>
                <p className="text-xs text-[var(--color-text-muted)]">{pkg.summary}</p>
                <div className="text-xs font-semibold text-[var(--color-primary)]">
                  {formatCurrencyTry(pkg.priceKurus)}
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (pathname === "/panel/belgeler") {
    return (
      <div className="space-y-6">
        <DemoBanner area="Belgelerim" />
        <EmptyState
          title="Henüz yüklenmiş özel dosya yok (Demo)"
          description="Web sitesi görselleri, logo ve destek ekran görüntüleri Aşama 7'de özel R2 depolamaya bağlanacaktır."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <DemoBanner area="Hesap ve Güvenlik Ayarları" />
      <Card>
        <CardHeader title="Oturum ve Güvenlik Ayarları (Demo)" />
        <CardBody className="space-y-3 text-sm text-[var(--color-text-muted)]">
          <p>E-posta doğrulama durumu: Doğrulanmış (Örnek Demo Görünümü)</p>
          <p>Şifre sıfırlama, oturum sonlandırma ve KVKK onay geçmişi Aşama 3&apos;te aktif edilecektir.</p>
        </CardBody>
      </Card>
    </div>
  );
}
