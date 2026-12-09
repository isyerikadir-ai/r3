import { useState, type FormEvent } from "react";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  DemoBanner,
  Input,
  Select,
  Textarea,
  useToast,
} from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "Yeni Web Sitesi Talebi — Müşteri Paneli",
    description: "Web tasarım brief formu önizlemesi.",
    path: "/panel/projeler/yeni-talep",
    noIndex: true,
  });
}

export default function PanelYeniWebTalebiPage() {
  const { pushToast } = useToast();
  const [siteName, setSiteName] = useState("");
  const [sector, setSector] = useState("");
  const [hasDomain, setHasDomain] = useState(false);
  const [hasHosting, setHasHosting] = useState(false);
  const [hasEmail, setHasEmail] = useState(false);
  const [wantsSetup, setWantsSetup] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (siteName.trim().length < 2) {
      setError("Web sitesi adı zorunludur.");
      return;
    }
    setError(undefined);
    pushToast({
      type: "info",
      title: "Demo Brief Doğrulandı",
      description: "15 alanlı tasarım brief kaydı Aşama 5/6'da D1 veritabanına bağlanacaktır.",
    });
  };

  return (
    <div className="space-y-6">
      <DemoBanner area="Web Tasarım Briefi" />
      <Card>
        <CardHeader
          title="Yeni Web Sitesi Tasarım Briefi (15 Alanlı Tasarım İskeleti)"
          description="Satın alınan web tasarım siparişi ile ilişkilendirilecek tasarım talebi formu."
        />
        <CardBody>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <Input
                id="brief-site-name"
                label="Web Sitesi Adı"
                required
                value={siteName}
                onChange={(e) => setSiteName(e.target.value)}
                error={error}
                placeholder="Örn: Firma Adı"
              />
              <Input
                id="brief-sector"
                label="Sektör"
                value={sector}
                onChange={(e) => setSector(e.target.value)}
                placeholder="Örn: Mimarlık, Danışmanlık"
              />
              <Input id="brief-audience" label="Hedef Kitle" placeholder="Bireysel / Kurumsal müşteriler" />
              <Select
                id="brief-type"
                label="Site Türü"
                options={[
                  { value: "corporate", label: "Kurumsal İnternet Sitesi" },
                  { value: "personal", label: "Kişisel Tanıtım Sitesi" },
                  { value: "portfolio", label: "Portföy Sitesi" },
                  { value: "blog", label: "Blog Sitesi" },
                ]}
              />
              <Input id="brief-pages" label="İstenen Sayfalar" placeholder="Ana sayfa, Hakkımızda, Hizmetler, İletişim" />
              <Input id="brief-colors" label="Renk Tercihleri" placeholder="Siyah & Sarı veya kurumsal renkler" />
              <Input id="brief-refs" label="Referans Siteler" placeholder="https://..." />
              <Input id="brief-logo" label="Logo Bilgisi" placeholder="Mevcut / Yeni logo hazırlanacak" />
              <Input id="brief-media" label="Görsel ve Metin Durumu" placeholder="Müşteri tarafından sağlanacak" />
              <Input id="brief-lang" label="Site Dili" defaultValue="Türkçe" />
            </div>

            <Textarea
              id="brief-desc"
              label="Tasarım Açıklaması"
              placeholder="Beklentilerinizi, özel modülleri ve notlarınızı yazın..."
            />

            <div className="grid sm:grid-cols-2 gap-3 pt-2">
              <Checkbox
                id="brief-domain"
                checked={hasDomain}
                onChange={(e) => setHasDomain(e.target.checked)}
                label="Alan adım (domain) mevcut"
              />
              <Checkbox
                id="brief-hosting"
                checked={hasHosting}
                onChange={(e) => setHasHosting(e.target.checked)}
                label="Hosting hesabım mevcut"
              />
              <Checkbox
                id="brief-email"
                checked={hasEmail}
                onChange={(e) => setHasEmail(e.target.checked)}
                label="Kurumsal e-posta hesabım mevcut"
              />
              <Checkbox
                id="brief-setup"
                checked={wantsSetup}
                onChange={(e) => setWantsSetup(e.target.checked)}
                label="Ek kurulum ve yapılandırma desteği istiyorum"
              />
            </div>

            <Button type="submit">Brief Formunu Doğrula (Demo)</Button>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
