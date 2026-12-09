import { Link, useLoaderData, type LoaderFunctionArgs } from "react-router";
import { Alert, Badge, Card, CardBody, CardHeader, EmptyState, Table } from "~/components/ui";
import { formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requireCustomerContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { getSystemSettings } from "~/server/repositories/settingsRepository";
import { getCustomerSupportBalance } from "~/server/repositories/supportMinutesRepository";

export function meta({ location }: { location: { pathname: string } }) {
  return buildPageMeta({
    title: "Müşteri Paneli · Destek Paketim ve Kalan Sürem",
    description: "Aylık 120 dakika AnyDesk teknik destek hakkı ve dakika kullanım dökümü.",
    path: location.pathname,
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireCustomerContext(request);
  const { db } = getLocalDatabase();

  const [balance, settings] = await Promise.all([
    getCustomerSupportBalance(db, ctx.customer!.id),
    getSystemSettings(db),
  ]);

  return {
    balance,
    settings,
    customerCode: ctx.customer!.customerCode,
  };
}

export default function PanelDestekSuresiPage() {
  const { balance, settings, customerCode } = useLoaderData<typeof loader>();

  const rolloverLabel =
    settings.minuteRolloverPolicy === "no_rollover"
      ? "Sonraki aya devretmez"
      : settings.minuteRolloverPolicy === "rollover_limited"
        ? "Kısmi devir uygulanır"
        : "Henüz karara bağlanmadı";

  const noShowLabel =
    settings.noShowDeductionPolicy === "no_deduction"
      ? "Dakika düşülmez"
      : settings.noShowDeductionPolicy === "deduct_slot"
        ? "Randevu süresi kadar düşülür"
        : "Henüz karara bağlanmadı";

  const whatsappLabel =
    settings.whatsappDeductionPolicy === "no_deduction"
      ? "WhatsApp yazışmalarından düşülmez"
      : settings.whatsappDeductionPolicy === "technical_work_only"
        ? "Yalnızca operatör teknik çalışma oturumlarında düşülür"
        : "Henüz karara bağlanmadı";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--color-text)]">
            Destek Paketim ve Kalan Destek Sürem
          </h2>
          <p className="text-sm text-[var(--color-text-muted)]">
            Müşteri No <span className="font-mono text-[var(--color-primary)]">{customerCode}</span>{" "}
            için doğrulanmış siparişler veya yetkili yönetici tanımlamalarıyla açılmış teknik destek
            hakları.
          </p>
        </div>
        <Link
          to="/panel/ek-hizmetler"
          className="inline-flex items-center px-4 py-2 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] text-sm font-semibold hover:brightness-95"
        >
          Destek Paketi / Ek Hizmet İncele
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardBody className="space-y-1">
            <div className="text-xs text-[var(--color-text-muted)]">Toplam Aktif Destek Hakkı</div>
            <div className="text-3xl font-bold text-[var(--color-primary)]">
              {balance.totalMinutes} dk
            </div>
            <div className="text-xs text-[var(--color-text-muted)]">
              Ana destek paketi tabanı: {settings.baseSupportMinutes} dk (2 saat)
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-1">
            <div className="text-xs text-[var(--color-text-muted)]">Kullanılan Destek Süresi</div>
            <div className="text-3xl font-bold text-[var(--color-text)]">
              {balance.usedMinutes} dk
            </div>
            <div className="text-xs text-[var(--color-text-muted)]">
              Denetlenebilir sunucu kayıtları
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-1">
            <div className="text-xs text-[var(--color-text-muted)]">Kalan Kullanılabilir Süre</div>
            <div className="text-3xl font-bold text-[var(--color-primary)]">
              {balance.remainingMinutes} dk
            </div>
            <div className="text-xs text-[var(--color-text-muted)]">
              Otomatik yenileme yoktur; dönem yeni siparişle yenilenir.
            </div>
          </CardBody>
        </Card>
      </div>

      <Alert variant="info" title="Uygulanan ve Kesinleşme Aşamasındaki Süre Politikaları">
        <ul className="list-disc pl-4 space-y-1 text-xs mt-1">
          <li>
            <strong>Kullanılmayan Dakikaların Devri:</strong> {rolloverLabel}
          </li>
          <li>
            <strong>Randevuya Katılmama (No-Show) Kuralı:</strong> {noShowLabel}
          </li>
          <li>
            <strong>WhatsApp Üzerinden Destek Süresi Düşümü:</strong> {whatsappLabel}
          </li>
          <li>
            <strong>Ek 30/60 Dakika Ücretlendirmesi:</strong>{" "}
            {settings.extraSupportPricingNote || "Henüz karara bağlanmadı"}
          </li>
        </ul>
      </Alert>

      <Card>
        <CardHeader title={`Tanımlı Destek Hakları (${balance.entitlements.length})`} />
        <CardBody>
          <Table
            rowKey={(r) => r.id}
            data={balance.entitlements}
            emptyFallback={
              <EmptyState
                title="Henüz aktif destek hakkı bulunmuyor"
                description="Doğrulanmış bir Shopier destek paketi siparişi veya yetkili yönetici tanımlaması sonrasında destek dakikanız burada görünür."
              />
            }
            columns={[
              {
                key: "src",
                header: "Kaynak",
                render: (r) => (r.pokOrderId ? "Doğrulanmış Sipariş" : "Yönetici Yetkilendirmesi"),
              },
              { key: "tot", header: "Toplam", render: (r) => `${r.totalMinutes} dk` },
              { key: "usd", header: "Kullanılan", render: (r) => `${r.usedMinutes} dk` },
              {
                key: "rem",
                header: "Kalan",
                render: (r) => (
                  <span className="font-semibold text-[var(--color-primary)]">
                    {Math.max(0, r.totalMinutes - r.usedMinutes)} dk
                  </span>
                ),
              },
              {
                key: "exp",
                header: "Geçerlilik (TSİ)",
                render: (r) =>
                  r.validUntilUtc
                    ? formatDateTimeIstanbul(new Date(r.validUntilUtc).toISOString())
                    : "Süresiz / Ek Paket",
              },
              {
                key: "st",
                header: "Durum",
                render: (r) => (
                  <Badge variant={r.status === "active" ? "success" : "neutral"}>{r.status}</Badge>
                ),
              },
            ]}
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={`AnyDesk / Teknik Destek Oturumları (${balance.sessions.length})`} />
        <CardBody>
          <Table
            rowKey={(r) => r.id}
            data={balance.sessions}
            emptyFallback={
              <EmptyState
                title="Henüz destek oturumu kaydı yok"
                description="AnyDesk teknik destek oturumlarınız başladığında süre dökümü burada listelenir."
              />
            }
            columns={[
              {
                key: "ch",
                header: "Kanal",
                render: (r) => (r.channel === "anydesk" ? "AnyDesk" : r.channel),
              },
              { key: "sum", header: "Konu", render: (r) => r.problemSummary ?? "—" },
              {
                key: "st",
                header: "Başlangıç (TSİ)",
                render: (r) => formatDateTimeIstanbul(new Date(r.startedAtUtc).toISOString()),
              },
              {
                key: "act",
                header: "Çalışma / Düşülen",
                render: (r) => `${r.activeMinutes} dk / ${r.billedMinutes} dk`,
              },
              {
                key: "stat",
                header: "Durum",
                render: (r) => <Badge variant={r.status === "completed" ? "success" : "brand"}>{r.status}</Badge>,
              },
            ]}
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={`Dakika Hareket Defteri (${balance.usageRows.length})`} />
        <CardBody>
          <Table
            rowKey={(r) => r.id}
            data={balance.usageRows}
            emptyFallback={
              <EmptyState
                title="Henüz dakika hareketi yok"
                description="Hak tanımlamaları ve düşümler bu denetlenebilir defterde tutulur."
              />
            }
            columns={[
              {
                key: "dt",
                header: "Tarih (TSİ)",
                render: (r) => formatDateTimeIstanbul(new Date(r.createdAt).toISOString()),
              },
              {
                key: "d",
                header: "Değişim",
                render: (r) => (
                  <span
                    className={`font-mono font-bold ${
                      r.deltaMinutes >= 0 ? "text-[#4ADE80]" : "text-[#F87171]"
                    }`}
                  >
                    {r.deltaMinutes >= 0 ? `+${r.deltaMinutes}` : r.deltaMinutes} dk
                  </span>
                ),
              },
              { key: "rsn", header: "Tür", render: (r) => r.reasonType },
              { key: "note", header: "Açıklama", render: (r) => r.note ?? "—" },
            ]}
          />
        </CardBody>
      </Card>
    </div>
  );
}
