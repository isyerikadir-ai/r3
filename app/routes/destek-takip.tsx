import { Form, Link, useLoaderData, type LoaderFunctionArgs } from "react-router";
import { PublicLayout } from "~/components/layout";
import { Alert, Badge, Button, Card, CardBody, CardHeader, Input } from "~/components/ui";
import { PUBLIC_INQUIRY_STATUS_LABELS, TICKET_CATEGORY_LABELS } from "~/lib/domainLabels";
import { formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { getLocalDatabase } from "~/server/db/client";
import { getPublicInquiryByCodeAndToken } from "~/server/repositories/supportRepository";
import { getClientIp } from "~/server/services/security";
import { getRateLimiter } from "~/server/services/securityPorts";

export function meta() {
  return buildPageMeta({
    title: "Ücretsiz Destek Talebi Takip",
    description: "Üyelik gerektirmeyen ön destek talebi durum ve yanıt sorgulama sayfası.",
    path: "/destek-takip",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const kod = (url.searchParams.get("kod") ?? "").trim();
  const token = (url.searchParams.get("token") ?? "").trim();

  if (!kod && !token) {
    return { searched: false, inquiry: null, kod: "", token: "", rateLimited: false };
  }

  const ip = getClientIp(request);
  const rate = await getRateLimiter().consume(`inquiry-track:${ip}`, 30, 60_000);
  if (!rate.allowed) {
    return {
      searched: true,
      inquiry: null,
      kod,
      token: "",
      rateLimited: true,
    };
  }

  const { db } = getLocalDatabase();
  const inquiry = await getPublicInquiryByCodeAndToken(db, {
    inquiryCode: kod,
    trackingToken: token,
  });

  return { searched: true, inquiry, kod, token, rateLimited: false };
}

export default function DestekTakipPage() {
  const { searched, inquiry, kod, token, rateLimited } = useLoaderData<typeof loader>();

  return (
    <PublicLayout>
      <section className="max-w-3xl mx-auto px-4 py-14 space-y-6">
        <div className="space-y-2">
          <Badge variant="brand">Misafir Talep Takibi</Badge>
          <h1 className="text-2xl sm:text-3xl font-extrabold">Ücretsiz Destek Talebi Sorgula</h1>
          <p className="text-sm text-[var(--color-text-muted)]">
            İletişim formu gönderiminde verilen talep numarası ve tekil güvenlik anahtarıyla ekibin
            yanıtını görebilirsiniz.
          </p>
        </div>

        <Card>
          <CardBody>
            <Form method="get" className="grid sm:grid-cols-2 gap-4 items-end">
              <Input
                id="tk-kod"
                name="kod"
                label="Talep Kodu"
                defaultValue={kod}
                placeholder="Örn: INQ-2026-000001"
                required
              />
              <Input
                id="tk-tok"
                name="token"
                label="Güvenlik Takip Anahtarı"
                defaultValue={token}
                required
              />
              <div className="sm:col-span-2 flex items-center gap-3">
                <Button type="submit">Talebi Görüntüle</Button>
                <Link to="/iletisim" className="text-xs text-[var(--color-primary)] hover:underline">
                  Yeni Talep Oluştur
                </Link>
              </div>
            </Form>
          </CardBody>
        </Card>

        {rateLimited ? (
          <Alert variant="danger" title="Çok Fazla Sorgulama">
            Güvenlik nedeniyle kısa sürede çok fazla talep sorgulaması yapıldı. Lütfen biraz sonra tekrar deneyin.
          </Alert>
        ) : (
          searched &&
          !inquiry && (
            <Alert variant="danger" title="Talep Bulunamadı">
              Girilen talep kodu ve güvenlik takip anahtarı eşleşmedi.
            </Alert>
          )
        )}

        {inquiry && (
          <Card>
            <CardHeader
              title={`${inquiry.inquiryCode} — ${inquiry.subject}`}
              action={
                <Badge variant={inquiry.status === "resolved" ? "success" : "brand"}>
                  {PUBLIC_INQUIRY_STATUS_LABELS[inquiry.status] ?? inquiry.status}
                </Badge>
              }
            />
            <CardBody className="space-y-4 text-sm">
              <div className="text-xs text-[var(--color-text-muted)] flex flex-wrap gap-4">
                <span>Gönderen: {inquiry.fullName}</span>
                <span>Kategori: {TICKET_CATEGORY_LABELS[inquiry.category] ?? inquiry.category}</span>
                <span>Tarih (TSİ): {formatDateTimeIstanbul(new Date(inquiry.createdAt).toISOString())}</span>
              </div>

              <div className="p-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)]">
                <div className="text-xs font-semibold text-[var(--color-text-muted)] mb-1">
                  Mesajınız
                </div>
                <p className="whitespace-pre-wrap">{inquiry.message}</p>
              </div>

              {inquiry.staffReply ? (
                <div className="p-4 rounded-lg border border-[var(--color-primary)] bg-[#1B1700]">
                  <div className="text-xs font-semibold text-[var(--color-primary)] mb-1">
                    POK Destek Ekibi Yanıtı
                  </div>
                  <p className="whitespace-pre-wrap">{inquiry.staffReply}</p>
                </div>
              ) : (
                <Alert variant="info" title="Henüz Yanıt Eklenmedi">
                  Talebiniz sıraya alındı; destek ekibimiz incelediğinde yanıt burada görünecektir.
                </Alert>
              )}
            </CardBody>
          </Card>
        )}
      </section>
    </PublicLayout>
  );
}
