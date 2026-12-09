import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { PublicLayout } from "~/components/layout";
import { Alert, Badge, Button, Card, CardBody, Checkbox, Input, useToast } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";

export function meta() {
  return buildPageMeta({
    title: "Kayıt Ol",
    description: "POK.COM.TR müşteri hesabı oluşturma ekranı.",
    path: "/kayit",
    noIndex: true,
  });
}

export default function KayitPage() {
  const { pushToast } = useToast();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [explicitConsent, setExplicitConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (firstName.trim().length < 2) next.firstName = "Ad en az 2 karakter olmalıdır.";
    if (lastName.trim().length < 2) next.lastName = "Soyad en az 2 karakter olmalıdır.";
    if (!email.includes("@")) next.email = "Geçerli bir e-posta adresi girin.";
    if (password.length < 10) next.password = "Şifre en az 10 karakter olmalıdır.";
    if (password !== passwordConfirm) next.passwordConfirm = "Şifreler eşleşmiyor.";
    if (!termsAccepted) next.termsAccepted = "Hizmet şartlarını onaylamanız gerekir.";
    setErrors(next);

    if (Object.keys(next).length === 0) {
      pushToast({
        type: "info",
        title: "Kayıt Formu Önizlemesi",
        description: "Gerçek üyelik, e-posta doğrulama ve müşteri numarası ataması Aşama 3'te eklenecektir.",
      });
    }
  };

  return (
    <PublicLayout>
      <section className="max-w-lg mx-auto px-4 py-14 space-y-6">
        <div className="space-y-2 text-center">
          <Badge variant="brand">Yeni Üyelik (Demo)</Badge>
          <h1 className="text-2xl sm:text-3xl font-bold">Müşteri Hesabı Oluştur</h1>
          <p className="text-xs text-[var(--color-text-muted)]">
            E-posta doğrulamasından sonra benzersiz müşteri numaranız (M-xxxxxx) otomatik atanır.
          </p>
        </div>

        <Alert variant="warning" title="Demo Kayıt Ekranı">
          Bu aşamada gerçek kullanıcı kaydı ve e-posta doğrulaması yapılmamaktadır.
        </Alert>

        <Card>
          <CardBody>
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Input
                  id="reg-first"
                  label="Ad"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  error={errors.firstName}
                />
                <Input
                  id="reg-last"
                  label="Soyad"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  error={errors.lastName}
                />
              </div>

              <Input
                id="reg-email"
                type="email"
                label="E-posta"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                error={errors.email}
              />

              <Input
                id="reg-pass"
                type="password"
                label="Şifre"
                required
                hint="En az 10 karakter kullanın."
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={errors.password}
              />

              <Input
                id="reg-pass2"
                type="password"
                label="Şifre Tekrarı"
                required
                value={passwordConfirm}
                onChange={(e) => setPasswordConfirm(e.target.value)}
                error={errors.passwordConfirm}
              />

              <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-3 text-xs text-[var(--color-text-muted)]">
                <strong>KVKK Aydınlatma Bilgilendirmesi (Taslak):</strong> Kişisel verilerinizin işlenmesine
                ilişkin bilgilendirme için{" "}
                <Link to="/yasal/kvkk-aydinlatma" className="text-[var(--color-primary)] underline">
                  KVKK Aydınlatma Metni&apos;ni
                </Link>{" "}
                inceleyebilirsiniz. Aydınlatma ve açık rıza metinleri ayrıdır.
              </div>

              <Checkbox
                id="reg-terms"
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                error={errors.termsAccepted}
                label={
                  <span>
                    <Link to="/yasal/hizmet-sartlari" className="text-[var(--color-primary)] underline">
                      Hizmet Şartları (Taslak)
                    </Link>{" "}
                    kapsamını okudum ve kabul ediyorum.
                  </span>
                }
              />

              <Checkbox
                id="reg-consent"
                checked={explicitConsent}
                onChange={(e) => setExplicitConsent(e.target.checked)}
                label="Açık rıza gerektiren bilgilendirme ve iletişim süreçlerine (isteğe bağlı / taslak) onay veriyorum."
              />

              <Button type="submit" className="w-full">
                Hesap Oluştur (Demo)
              </Button>
            </form>

            <p className="text-xs text-center text-[var(--color-text-muted)] mt-4">
              Zaten hesabınız var mı?{" "}
              <Link to="/giris" className="text-[var(--color-primary)] font-medium hover:underline">
                Giriş Yap
              </Link>
            </p>
          </CardBody>
        </Card>
      </section>
    </PublicLayout>
  );
}
