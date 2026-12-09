import { useState, type FormEvent } from "react";
import { PublicLayout } from "~/components/layout";
import { Alert, Badge, Button, Card, CardBody, Input, Select, Textarea, useToast } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "İletişim",
    description: "POK.COM.TR ile web tasarımı, kurulum ve teknik destek talepleriniz için iletişime geçin.",
    path: "/iletisim",
  });
}

export default function IletisimPage() {
  const { pushToast } = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState("web_design");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (name.trim().length < 2) nextErrors.name = "Lütfen adınızı ve soyadınızı girin.";
    if (!email.includes("@")) nextErrors.email = "Geçerli bir e-posta adresi girin.";
    if (message.trim().length < 10) nextErrors.message = "Mesajınız en az 10 karakter olmalıdır.";
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length === 0) {
      pushToast({
        type: "info",
        title: "Demo Form Doğrulaması Başarılı",
        description: "Gerçek e-posta gönderimi ve Turnstile doğrulaması sonraki aşamalarda bağlanacaktır.",
      });
      setMessage("");
    }
  };

  return (
    <PublicLayout>
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8">
        <div className="space-y-3">
          <Badge variant="brand">İletişim</Badge>
          <h1 className="text-3xl sm:text-4xl font-bold">Bizimle İletişime Geçin</h1>
          <p className="text-[var(--color-text-muted)]">
            Hizmet kapsamı, kurulum veya teknik destek sorularınız için formu doldurabilirsiniz.
          </p>
        </div>

        <Alert variant="warning" title="Yerel Geliştirme Formu (Demo)">
          Bu form Aşama 1&apos;de istemci tarafı doğrulamayı gösterir; henüz sunucuya mesaj göndermez.
        </Alert>

        <Card>
          <CardBody>
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <Input
                  id="contact-name"
                  label="Ad Soyad"
                  required
                  placeholder="Adınız Soyadınız"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  error={errors.name}
                />
                <Input
                  id="contact-email"
                  type="email"
                  label="E-posta"
                  required
                  placeholder="ornek@eposta.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  error={errors.email}
                />
              </div>

              <Select
                id="contact-topic"
                label="Konu"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                options={[
                  { value: "web_design", label: "Web Sitesi Tasarımı" },
                  { value: "setup", label: "Kurulum ve Yapılandırma" },
                  { value: "support", label: "Aylık 120 Dk Teknik Destek" },
                  { value: "other", label: "Diğer" },
                ]}
              />

              <Textarea
                id="contact-message"
                label="Mesajınız"
                required
                placeholder="İhtiyacınızı kısaca açıklayın..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                error={errors.message}
              />

              <Button type="submit">Mesajı Doğrula (Demo)</Button>
            </form>
          </CardBody>
        </Card>
      </section>
    </PublicLayout>
  );
}
