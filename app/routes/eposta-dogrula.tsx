import { Link, useLoaderData, type LoaderFunctionArgs } from "react-router";
import { CheckCircle2, XCircle } from "lucide-react";
import { PublicLayout } from "~/components/layout";
import { Alert, Badge, Card, CardBody } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";
import { getAuth } from "~/server/auth/auth";
import { getLocalDatabase } from "~/server/db/client";
import { customers } from "~/server/db/schema";
import { consumeEmailVerificationTokenHash } from "~/server/services/customerCode";
import { getClientIp } from "~/server/services/security";
import { getRateLimiter } from "~/server/services/securityPorts";
import { eq } from "drizzle-orm";

export function meta() {
  return buildPageMeta({
    title: "E-posta Doğrulama",
    description: "POK.COM.TR e-posta doğrulama sonucu.",
    path: "/eposta-dogrula",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");

  if (!token) {
    return {
      status: "missing" as const,
      message: "Doğrulama bağlantısı eksik görünüyor.",
      customerCode: null,
    };
  }

  const ip = getClientIp(request);
  const rate = await getRateLimiter().consume(`verify-email:${ip}`, 30, 60_000);
  if (!rate.allowed) {
    return {
      status: "error" as const,
      message: `Çok fazla doğrulama denemesi yapıldı. ${rate.retryAfterSeconds} saniye sonra tekrar deneyin.`,
      customerCode: null,
    };
  }

  const { adapter, db } = getLocalDatabase();
  const consumed = await consumeEmailVerificationTokenHash(adapter, token);

  if (consumed.status === "already_used") {
    return {
      status: "error" as const,
      message: "Bu doğrulama bağlantısı daha önce kullanılmış. İkinci kez kullanılamaz.",
      customerCode: null,
    };
  }
  if (consumed.status === "expired") {
    return {
      status: "error" as const,
      message: "Doğrulama bağlantısının süresi dolmuştur. Giriş ekranından yeni bağlantı isteyebilirsiniz.",
      customerCode: null,
    };
  }
  if (consumed.status === "not_found") {
    return {
      status: "error" as const,
      message: "Doğrulama bağlantısı geçersizdir.",
      customerCode: null,
    };
  }

  const auth = getAuth(request);
  try {
    await auth.api.verifyEmail({
      query: { token },
      headers: request.headers,
    });

    let customerCode: string | null = null;
    if (consumed.userId) {
      const [cust] = await db
        .select()
        .from(customers)
        .where(eq(customers.userId, consumed.userId))
        .limit(1);
      customerCode = cust?.customerCode ?? null;
    }

    return {
      status: "verified" as const,
      message: "E-posta adresiniz başarıyla doğrulandı ve müşteri hesabınız aktifleştirildi.",
      customerCode,
    };
  } catch {
    return {
      status: "error" as const,
      message: "Doğrulama işlemi tamamlanamadı veya token geçersiz.",
      customerCode: null,
    };
  }
}

export default function EpostaDogrulaPage() {
  const data = useLoaderData<typeof loader>();

  return (
    <PublicLayout>
      <section className="max-w-lg mx-auto px-4 py-16">
        <Card>
          <CardBody className="space-y-5 text-center">
            <Badge variant={data.status === "verified" ? "success" : "danger"}>
              E-posta Doğrulama
            </Badge>

            {data.status === "verified" ? (
              <>
                <div className="w-12 h-12 rounded-full bg-[#0B2917] border border-[#166534] mx-auto flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6 text-[#4ADE80]" />
                </div>
                <h1 className="text-2xl font-bold">Hesabınız Aktifleştirildi</h1>
                <p className="text-sm text-[var(--color-text-muted)]">{data.message}</p>
                {data.customerCode && (
                  <Alert variant="success" title="Atanan Müşteri Numaranız">
                    Benzersiz müşteri numaranız:{" "}
                    <strong className="font-mono text-[var(--color-primary)]">
                      {data.customerCode}
                    </strong>
                  </Alert>
                )}
                <Link
                  to="/giris"
                  className="inline-flex items-center justify-center px-6 py-2.5 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] font-semibold text-sm hover:bg-[var(--color-primary-hover)]"
                >
                  Şimdi Giriş Yap
                </Link>
              </>
            ) : (
              <>
                <div className="w-12 h-12 rounded-full bg-[#2C1012] border border-[#991B1B] mx-auto flex items-center justify-center">
                  <XCircle className="w-6 h-6 text-[#F87171]" />
                </div>
                <h1 className="text-2xl font-bold">Doğrulama Başarısız</h1>
                <p className="text-sm text-[var(--color-text-muted)]">{data.message}</p>
                <div className="flex justify-center gap-3">
                  <Link
                    to="/giris"
                    className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] font-semibold text-sm"
                  >
                    Giriş Sayfası
                  </Link>
                  <Link
                    to="/kayit"
                    className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg border border-[var(--color-border)] text-sm font-medium"
                  >
                    Kayıt Ol
                  </Link>
                </div>
              </>
            )}
          </CardBody>
        </Card>
      </section>
    </PublicLayout>
  );
}
