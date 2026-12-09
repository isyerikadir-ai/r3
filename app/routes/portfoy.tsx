import { PublicLayout } from "~/components/layout";
import { Badge, Card, CardBody, DemoBanner } from "~/components/ui";
import { MOCK_PORTFOLIO } from "~/data/mock/pokData";
import { buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "Portföy",
    description: "POK.COM.TR web sitesi tasarımı ve kurulum örnekleri.",
    path: "/portfoy",
  });
}

export default function PortfoyPage() {
  return (
    <PublicLayout>
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8">
        <div className="space-y-3">
          <Badge variant="brand">Portföy</Badge>
          <h1 className="text-3xl sm:text-4xl font-bold">Örnek Web Tasarım Çalışmaları</h1>
        </div>

        <DemoBanner area="Portföy Önizlemesi" />

        <div className="grid md:grid-cols-3 gap-6">
          {MOCK_PORTFOLIO.map((item) => (
            <Card key={item.id}>
              <CardBody className="space-y-3">
                <div className="h-36 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)] flex items-center justify-center text-xs text-[var(--color-text-muted)]">
                  Örnek Ekran Alanı
                </div>
                <Badge variant="neutral">{item.category}</Badge>
                <h2 className="text-base font-bold">{item.title}</h2>
                <p className="text-xs text-[var(--color-primary)] font-mono">{item.stack}</p>
                <p className="text-xs text-[var(--color-text-muted)]">{item.note}</p>
              </CardBody>
            </Card>
          ))}
        </div>
      </section>
    </PublicLayout>
  );
}
