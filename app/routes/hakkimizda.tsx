import { Link } from "react-router";
import { PublicLayout } from "~/components/layout";
import { Badge, Card, CardBody } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "Hakkımızda",
    description:
      "POK.COM.TR hakkında: şeffaf mülkiyet ilkesiyle web tasarımı, kurulum yapılandırma ve uzaktan teknik destek yaklaşımımız.",
    path: "/hakkimizda",
  });
}

export default function HakkimizdaPage() {
  return (
    <PublicLayout>
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8">
        <div className="space-y-3">
          <Badge variant="brand">POK Hakkında</Badge>
          <h1 className="text-3xl sm:text-4xl font-bold">Şeffaf, güvenilir ve mülkiyeti size bırakan bilişim hizmeti.</h1>
          <p className="text-[var(--color-text-muted)] text-base leading-relaxed">
            POK.COM.TR; bireysel kullanıcılar ve işletmeler için web sitesi tasarımı, altyapı kurulumu ve
            randevulu uzaktan teknik destek süreçlerini tek çatı altında standartlaştırmak amacıyla tasarlandı.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-6">
          <Card>
            <CardBody className="space-y-2">
              <h2 className="text-lg font-bold text-[var(--color-primary)]">Değişmez Mülkiyet İlkesi</h2>
              <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">
                POK hosting veya alan adı satıcısı değildir. Müşterilerimiz kendi adlarına alan adı,
                hosting ve e-posta alır; hiçbir zaman sağlayıcı bağımlılığı yaşamaz.
              </p>
            </CardBody>
          </Card>
          <Card>
            <CardBody className="space-y-2">
              <h2 className="text-lg font-bold text-[var(--color-primary)]">Kayıtlı ve Ölçülebilir Destek</h2>
              <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">
                Her destek talebi numaralandırılır, randevular Türkiye saatiyle planlanır ve aylık 120
                dakikalık AnyDesk destek hakkı şeffaf biçimde takip edilir.
              </p>
            </CardBody>
          </Card>
        </div>

        <div>
          <Link
            to="/paketler"
            className="inline-flex items-center px-5 py-2.5 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] font-semibold text-sm hover:bg-[var(--color-primary-hover)]"
          >
            Paketleri İncele
          </Link>
        </div>
      </section>
    </PublicLayout>
  );
}
