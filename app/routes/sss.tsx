import { useState } from "react";
import { Link } from "react-router";
import { PublicLayout } from "~/components/layout";
import { FaqAccordion, JsonLd } from "~/components/public/PublicBlocks";
import { Alert, Badge } from "~/components/ui";
import { MOCK_FAQS } from "~/data/mock/pokData";
import { buildFaqJsonLd, buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "Sıkça Sorulan Sorular",
    description:
      "POK.COM.TR hakkında 15 temel soru: web tasarım süreci, hosting/alan adı mülkiyeti, IMAP/POP3, Windows/macOS/Linux, AnyDesk, 120 dk destek ve WhatsApp.",
    path: "/sikca-sorulan-sorular",
  });
}

export default function SssPage() {
  const categories = ["Tümü", ...Array.from(new Set(MOCK_FAQS.map((f) => f.category)))];
  const [activeCat, setActiveCat] = useState("Tümü");

  const filteredFaqs =
    activeCat === "Tümü" ? MOCK_FAQS : MOCK_FAQS.filter((f) => f.category === activeCat);

  return (
    <PublicLayout>
      <JsonLd data={buildFaqJsonLd(MOCK_FAQS)} />

      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8">
        <div className="space-y-3">
          <Badge variant="brand">Sıkça Sorulan Sorular</Badge>
          <h1 className="text-3xl sm:text-4xl font-extrabold">
            Hizmet Kapsamı, Mülkiyet ve Destek Hakkında Merak Edilenler
          </h1>
          <p className="text-[var(--color-text-muted)] text-base">
            Tüm sorulara yönetici panelinden güncellenebilen merkezi içerik yapısıyla şeffaf yanıtlar
            sunuyoruz.
          </p>
        </div>

        <Alert variant="info" title="Yönetilebilir Politika Alanları">
          Henüz kesinleşmemiş işletme politikaları (örneğin kullanılmayan destek dakikalarının sonraki aya
          devri veya hafta sonu çalışma saatleri) yönetici panelinden yapılandırılabilir şekilde
          tutulmaktadır.
        </Alert>

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="SSS kategorileri">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={activeCat === cat}
              onClick={() => setActiveCat(cat)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                activeCat === cat
                  ? "bg-[var(--color-primary)] text-[var(--color-primary-foreground)] border-[var(--color-primary)]"
                  : "bg-[var(--color-surface)] text-[var(--color-text-muted)] border-[var(--color-border)] hover:text-[var(--color-text)]"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <FaqAccordion items={filteredFaqs} />

        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold">Aradığınız yanıtı bulamadınız mı?</h2>
            <p className="text-xs text-[var(--color-text-muted)] mt-1">
              İletişim sayfamızdan bize doğrudan yazabilirsiniz.
            </p>
          </div>
          <Link
            to="/iletisim"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] font-semibold text-sm hover:bg-[var(--color-primary-hover)]"
          >
            İletişime Geç
          </Link>
        </div>
      </section>
    </PublicLayout>
  );
}
