import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { PublicLayout } from "~/components/layout";
import { Alert, Badge, Button, Card, CardBody, Input, useToast } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "Giriş Yap",
    description: "POK.COM.TR müşteri paneli giriş ekranı.",
    path: "/giris",
    noIndex: true,
  });
}

export default function GirisPage() {
  const { pushToast } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!email.includes("@")) next.email = "Geçerli bir e-posta adresi girin.";
    if (password.length < 6) next.password = "Lütfen şifrenizi girin.";
    setErrors(next);

    if (Object.keys(next).length === 0) {
      pushToast({
        type: "info",
        title: "Demo Giriş Doğrulaması",
        description: "Gerçek kimlik doğrulama Aşama 3'te bağlanacaktır. Panel tasarımını /panel yolundan inceleyebilirsiniz.",
      });
    }
  };

  return (
    <PublicLayout>
      <section className="max-w-md mx-auto px-4 py-14 space-y-6">
        <div className="space-y-2 text-center">
          <Badge variant="brand">Müşteri Girişi (Demo)</Badge>
          <h1 className="text-2xl sm:text-3xl font-bold">Hesabınıza Giriş Yapın</h1>
        </div>

        <Alert variant="warning" title="Demo Giriş Ekranı">
          Şu an gerçek oturum açma kapalıdır. Tasarımı incelemek için{" "}
          <Link to="/panel" className="text-[var(--color-primary)] underline">
            Müşteri Paneli (Demo)
          </Link>{" "}
          sayfasını açabilirsiniz.
        </Alert>

        <Card>
          <CardBody>
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <Input
                id="login-email"
                type="email"
                label="E-posta"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                error={errors.email}
              />
              <Input
                id="login-password"
                type="password"
                label="Şifre"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={errors.password}
              />
              <Button type="submit" className="w-full">
                Giriş Yap (Demo)
              </Button>
            </form>
            <p className="text-xs text-center text-[var(--color-text-muted)] mt-4">
              Hesabınız yok mu?{" "}
              <Link to="/kayit" className="text-[var(--color-primary)] font-medium hover:underline">
                Kayıt Ol
              </Link>
            </p>
          </CardBody>
        </Card>
      </section>
    </PublicLayout>
  );
}
