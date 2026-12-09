import { ExternalLink, MessageSquare, PlusCircle } from "lucide-react";
import { Link, useLoaderData, type LoaderFunctionArgs } from "react-router";
import { Alert, Badge, Card, CardBody, CardHeader, EmptyState, Table } from "~/components/ui";
import {
  TICKET_CATEGORY_LABELS,
  TICKET_PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
} from "~/lib/domainLabels";
import { formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requireCustomerContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { buildOfficialWhatsappUrl, getSystemSettings } from "~/server/repositories/settingsRepository";
import { listCustomerTickets } from "~/server/repositories/supportRepository";

export function meta() {
  return buildPageMeta({
    title: "Müşteri Paneli · Destek Taleplerim",
    description: "POK destek talepleriniz ve isteğe bağlı WhatsApp Business kanalı.",
    path: "/panel/destek",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireCustomerContext(request);
  const { db } = getLocalDatabase();
  const [tickets, settings] = await Promise.all([
    listCustomerTickets(db, ctx.customer!.id),
    getSystemSettings(db),
  ]);

  const whatsappUrl = buildOfficialWhatsappUrl(
    settings.whatsappBusinessNumber,
    `Merhaba, POK Müşteri Numaram: ${ctx.customer!.customerCode}. Destek talebim hakkında yazıyorum.`,
  );

  return {
    tickets,
    customerCode: ctx.customer!.customerCode,
    whatsappUrl,
  };
}

export default function PanelDestekPage() {
  const { tickets, customerCode, whatsappUrl } = useLoaderData<typeof loader>();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--color-text)]">Destek Taleplerim</h2>
          <p className="text-sm text-[var(--color-text-muted)]">
            Yalnızca <span className="font-mono text-[var(--color-primary)]">{customerCode}</span>{" "}
            hesabınıza ait destek kayıtları görüntülenir. Talep oluşturmak dakika tüketmez.
          </p>
        </div>
        <Link
          to="/panel/destek/yeni"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] text-sm font-semibold hover:brightness-95"
        >
          <PlusCircle className="w-4 h-4" />
          <span>Yeni Destek Talebi</span>
        </Link>
      </div>

      <Card>
        <CardBody className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <MessageSquare className="w-4 h-4 text-[var(--color-primary)]" />
              <span>WhatsApp Business ile Destek Talebi Başlat (İsteğe Bağlı)</span>
            </div>
            <p className="text-xs text-[var(--color-text-muted)]">
              WhatsApp kullanmak zorunlu değildir; panel talepleri aynı destek ekibi tarafından
              takip edilir. WhatsApp üzerinden yazarsanız operatörümüz görüşmeyi manuel olarak{" "}
              <span className="font-mono text-[var(--color-primary)]">{customerCode}</span> ile
              eşleştirir.
            </p>
          </div>
          {whatsappUrl ? (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--color-primary)] text-[var(--color-primary)] text-xs font-semibold whitespace-nowrap hover:bg-[#1B1700]"
            >
              <span>WhatsApp ile Başlat</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ) : (
            <Badge variant="neutral">WhatsApp Numarası Henüz Tanımlı Değil</Badge>
          )}
        </CardBody>
      </Card>

      <Alert variant="info" title="Bilgilendirme">
        İlk bilgi talebi, mesajlaşma veya randevu planlaması otomatik olarak aylık destek sürenizden
        dakika düşmez.
      </Alert>

      <Card>
        <CardHeader title={`Talepler (${tickets.length})`} />
        <CardBody>
          <Table
            rowKey={(r) => r.id}
            data={tickets}
            emptyFallback={
              <EmptyState
                title="Henüz destek talebiniz yok"
                description="Yeni Destek Talebi düğmesini kullanarak ilk destek kaydınızı açabilirsiniz."
              />
            }
            columns={[
              {
                key: "code",
                header: "Talep No",
                render: (r) => (
                  <Link
                    to={`/panel/destek/${r.id}`}
                    className="font-mono font-semibold text-[var(--color-primary)] hover:underline"
                  >
                    {r.ticketCode}
                  </Link>
                ),
              },
              { key: "sub", header: "Konu", render: (r) => r.subject },
              {
                key: "cat",
                header: "Kategori",
                render: (r) => (
                  <span className="text-xs text-[var(--color-text-muted)]">
                    {TICKET_CATEGORY_LABELS[r.category] ?? r.category}
                  </span>
                ),
              },
              {
                key: "pri",
                header: "Öncelik",
                render: (r) => (
                  <Badge variant={r.priority === "urgent" || r.priority === "high" ? "warning" : "neutral"}>
                    {TICKET_PRIORITY_LABELS[r.priority] ?? r.priority}
                  </Badge>
                ),
              },
              {
                key: "st",
                header: "Durum",
                render: (r) => (
                  <Badge
                    variant={
                      r.status === "resolved" || r.status === "closed"
                        ? "success"
                        : r.status === "waiting_customer"
                          ? "warning"
                          : "brand"
                    }
                  >
                    {TICKET_STATUS_LABELS[r.status] ?? r.status}
                  </Badge>
                ),
              },
              {
                key: "dt",
                header: "Güncelleme (TSİ)",
                render: (r) => (
                  <span className="text-xs whitespace-nowrap">
                    {formatDateTimeIstanbul(new Date(r.updatedAt).toISOString())}
                  </span>
                ),
              },
              {
                key: "det",
                header: "Detay",
                render: (r) => (
                  <Link
                    to={`/panel/destek/${r.id}`}
                    className="text-xs font-semibold text-[var(--color-primary)] hover:underline"
                  >
                    Görüntüle →
                  </Link>
                ),
              },
            ]}
          />
        </CardBody>
      </Card>
    </div>
  );
}
