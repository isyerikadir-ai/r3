import { PublicLayout } from "~/components/layout";
import { Badge, Card, CardBody } from "~/components/ui";
import { MOCK_FAQS } from "~/data/mock/pokData";
import { buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "Sıkça Sorulan Sorular",
    description:
      "POK.COM.TR iş modeli, alan adı ve hosting mülkiyeti, AnyDesk uzaktan destek ve Shopier ödeme hakkında sıkça sorulan sorular.",
    path: "/sikca-sorulan-sorular",
  });
}

export default function SssPage() {
  return (
    <PublicLayout>
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8">
        <div className="space-y-3">
          <Badge variant="brand">SSS</Badge>
          <h1 className="text-3xl sm:text-4xl font-bold">Sıkça Sorulan Sorular</h1>
        </div>

        <div className="space-y-4">
          {MOCK_FAQS.map((faq) => (
            <Card key={faq.q}>
              <CardBody className="space-y-2">
                <h2 className="text-base font-semibold text-[var(--color-primary)]">{faq.q}</h2>
                <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">{faq.a}</p>
              </CardBody>
            </Card>
          ))}
        </div>
      </section>
    </PublicLayout>
  );
}
