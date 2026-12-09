import { useParams } from "react-router";
import { PublicLayout } from "~/components/layout";
import { Alert, Badge, Card, CardBody } from "~/components/ui";
import { LEGAL_DRAFT_DOCS } from "~/data/mock/pokData";
import { buildPageMeta } from "~/lib/seo";

export function meta({ params }: { params: { slug?: string } }) {
  const doc = params.slug ? LEGAL_DRAFT_DOCS[params.slug] : undefined;
  return buildPageMeta({
    title: doc?.title ?? "Yasal Bilgilendirme (Taslak)",
    description: doc?.summary ?? "Hukuki onay bekleyen yasal metin taslağı.",
    path: `/yasal/${params.slug ?? "kvkk-aydinlatma"}`,
  });
}

export default function YasalSayfa() {
  const { slug } = useParams();
  const doc = (slug && LEGAL_DRAFT_DOCS[slug]) || LEGAL_DRAFT_DOCS["kvkk-aydinlatma"];

  return (
    <PublicLayout>
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-6">
        <div className="space-y-2">
          <Badge variant="warning">TASLAK METİN · HUKUKİ ONAY BEKLİYOR</Badge>
          <h1 className="text-3xl font-bold">{doc.title}</h1>
          <p className="text-sm text-[var(--color-text-muted)]">{doc.summary}</p>
        </div>

        <Alert variant="warning" title="Hukuki Uyarı">
          Bu metin henüz hukuk danışmanı ve mali müşavir tarafından onaylanmamış bir yer tutucu taslaktır.
          Canlıya geçiş öncesinde yönetici panelinden kesinleştirilmiş metin ile güncellenecektir.
        </Alert>

        <Card>
          <CardBody className="space-y-4 text-sm text-[var(--color-text-muted)] leading-relaxed">
            {doc.sections.map((section, idx) => (
              <p key={idx}>{section}</p>
            ))}
          </CardBody>
        </Card>
      </section>
    </PublicLayout>
  );
}
