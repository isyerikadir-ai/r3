import { Link } from "react-router";
import { ArrowRight, CheckCircle2, ShieldCheck, Terminal } from "lucide-react";
import { PublicLayout } from "~/components/layout";
import { Badge, Card, CardBody } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "Hakkımızda",
    description:
      "POK.COM.TR hakkında: şeffaf mülkiyet ilkesiyle kişiye özel web tasarımı, kurulum desteği ve Windows, macOS, Linux uzaktan teknik destek yaklaşımımız.",
    path: "/hakkimizda",
  });
}

export default function HakkimizdaPage() {
  return (
    <PublicLayout>
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-10">
        <div className="space-y-4">
          <Badge variant="brand">POK Hakkında</Badge>
          <h1 className="text-3xl sm:text-4xl font-extrabold leading-tight">
            Mülkiyeti sizde bırakan, şeffaf ve sürdürülebilir{" "}
            <span className="text-[var(--color-primary)]">bilişim desteği.</span>
          </h1>
          <p className="text-base text-[var(--color-text-muted)] leading-relaxed">
            POK.COM.TR; Türkiye&apos;deki bireysel müşterilere ve işletmelere kişiye özel web sitesi
            tasarımı, alan adı/hosting/e-posta kurulum yapılandırması ve randevulu uzaktan teknik destek
            sunmak üzere tasarlanmış bir platformdur.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          <Card>
            <CardBody className="space-y-3">
              <ShieldCheck className="w-6 h-6 text-[var(--color-primary)]" aria-hidden="true" />
              <h2 className="text-lg font-bold">Hosting &amp; Domain Satıcısı Değiliz</h2>
              <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">
                Tüm alan adı, hosting ve kurumsal e-posta hesapları doğrudan müşterinin kendi adına satın
                alınır. Müşterilerimiz hiçbir zaman sağlayıcı kilitlenmesi yaşamaz.
              </p>
            </CardBody>
          </Card>

          <Card>
            <CardBody className="space-y-3">
              <Terminal className="w-6 h-6 text-[var(--color-primary)]" aria-hidden="true" />
              <h2 className="text-lg font-bold">Çoklu İşletim Sistemi Desteği</h2>
              <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">
                Windows, macOS ve Linux masaüstü ortamları ile Android ve iPhone cihazlarda kurulum ve
                AnyDesk üzerinden müşteri onaylı uzaktan teknik destek sağlıyoruz.
              </p>
            </CardBody>
          </Card>

          <Card>
            <CardBody className="space-y-3">
              <CheckCircle2 className="w-6 h-6 text-[var(--color-primary)]" aria-hidden="true" />
              <h2 className="text-lg font-bold">Kayıtlı ve Ölçülebilir Süreç</h2>
              <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">
                Tasarım briefinden revizyonlara, destek taleplerinden aylık 120 dakika sayacına kadar tüm
                işlemler tek müşteri panelinden şeffaf biçimde izlenir.
              </p>
            </CardBody>
          </Card>
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold">Hizmetlerimizi ve Paketlerimizi İnceleyin</h2>
            <p className="text-xs text-[var(--color-text-muted)] mt-1">
              İhtiyacınıza en uygun kapsamı seçin veya sorularınız için iletişime geçin.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/hizmetler"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] font-semibold text-sm hover:bg-[var(--color-primary-hover)]"
            >
              <span>Hizmetleri Keşfet</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              to="/iletisim"
              className="inline-flex items-center px-5 py-2.5 rounded-lg border border-[var(--color-border)] text-sm font-medium hover:border-[var(--color-primary)]"
            >
              İletişim
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
