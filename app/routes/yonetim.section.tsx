import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useLocation,
  useNavigation,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "react-router";
import { ADMIN_MENU_ITEMS } from "~/components/layout/navigationData";
import { Alert, Badge, Button, Card, CardBody, EmptyState, Select, Table, Textarea } from "~/components/ui";
import { PROJECT_STATUS_LABELS } from "~/lib/domainLabels";
import { formatCurrencyTry, formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requireManagementContext, requirePermission } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import {
  listAddonProductsForStaff,
  listBriefsForStaff,
  listNotificationsForStaff,
  listRevisionsForStaff,
  listSubscriptionsForStaff,
  updateRevisionByStaff,
} from "~/server/repositories/projectRepository";
import { retryNotificationByAdmin } from "~/server/services/notificationService";
import { assertSameOrigin } from "~/server/services/security";

export async function loader({ request }: LoaderFunctionArgs) {
  await requireManagementContext(request);
  const url = new URL(request.url);
  const { db } = getLocalDatabase();

  if (url.pathname === "/yonetim/briefler") {
    const briefs = await listBriefsForStaff(db);
    return { view: "briefler" as const, briefs };
  }
  if (url.pathname === "/yonetim/revizyonlar") {
    await requirePermission(request, "manage_projects");
    const revisions = await listRevisionsForStaff(db);
    return { view: "revizyonlar" as const, revisions };
  }
  if (url.pathname === "/yonetim/ek-hizmetler") {
    const addons = await listAddonProductsForStaff(db);
    return {
      view: "ek-hizmetler" as const,
      addons: addons.filter((a) => a.categorySlug === "setup" || a.categorySlug === "support_extra"),
    };
  }
  if (url.pathname === "/yonetim/abonelikler") {
    const subscriptions = await listSubscriptionsForStaff(db);
    return { view: "abonelikler" as const, subscriptions };
  }
  if (url.pathname === "/yonetim/bildirimler") {
    const notifications = await listNotificationsForStaff(db);
    return { view: "bildirimler" as const, notifications };
  }

  return { view: "other" as const };
}

export async function action({ request }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) {
    return { error: "Güvenlik doğrulaması başarısız (Origin hatası)." };
  }
  const actor = await requirePermission(request, "manage_projects");
  const formData = await request.formData();
  const intent = String(formData.get("intent") || "");
  const { db } = getLocalDatabase();

  if (intent === "update-revision") {
    try {
      await updateRevisionByStaff(db, {
        revisionId: String(formData.get("revisionId") || ""),
        status: String(formData.get("status") || "in_progress") as
          | "requested"
          | "in_progress"
          | "completed"
          | "rejected",
        responseNotes: String(formData.get("responseNotes") || ""),
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        request,
      });
      return { ok: "Revizyon durumu güncellendi." };
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Revizyon güncellenemedi." };
    }
  }

  if (intent === "retry-notification") {
    try {
      await retryNotificationByAdmin(db, String(formData.get("notificationId") || ""));
      return { ok: "Bildirim yeniden gönderim kuyruğuna alındı." };
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Bildirim yeniden kuyruğa alınamadı." };
    }
  }

  return { error: "Desteklenmeyen işlem." };
}

export function meta({ location }: { location: { pathname: string } }) {
  const active = ADMIN_MENU_ITEMS.find((i) => i.to === location.pathname);
  return buildPageMeta({
    title: `Yönetim · ${active?.label ?? "Modül"}`,
    description: "POK.COM.TR yönetici paneli operasyon ekranı.",
    path: location.pathname,
    noIndex: true,
  });
}

export default function YonetimSectionPage() {
  const { pathname } = useLocation();
  const data = useLoaderData<typeof loader>();
  const actionData = useActionData<{ ok?: string; error?: string }>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";
  const activeMenu = ADMIN_MENU_ITEMS.find((item) => item.to === pathname);
  const title = activeMenu?.label ?? "Yönetim Modülü";

  if (data.view === "briefler") {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold">{title}</h2>
          <Badge variant="brand">{data.briefs.length} Brief</Badge>
        </div>
        <Card>
          <CardBody>
            <Table
              rowKey={(r) => r.brief.id}
              data={data.briefs}
              emptyFallback={<EmptyState title="Henüz brief gönderilmemiş" description="Müşteriler web tasarım projeleri için brief doldurduğunda burada görünür." />}
              columns={[
                { key: "p", header: "Proje", render: (r) => <span className="font-mono">{r.projectCode}</span> },
                { key: "c", header: "Müşteri", render: (r) => <span className="font-mono text-[var(--color-primary)]">{r.customerCode}</span> },
                { key: "s", header: "Site / Marka", render: (r) => r.brief.siteName },
                { key: "sec", header: "Sektör", render: (r) => r.brief.sector ?? "-" },
                { key: "st", header: "Proje Durumu", render: (r) => <Badge variant="neutral">{PROJECT_STATUS_LABELS[r.projectStatus]}</Badge> },
                { key: "dt", header: "Tarih", render: (r) => formatDateTimeIstanbul(new Date(r.brief.submittedAt).toISOString()) },
              ]}
            />
          </CardBody>
        </Card>
      </div>
    );
  }

  if (data.view === "revizyonlar") {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold">{title}</h2>
          <Badge variant="brand">{data.revisions.length} Revizyon</Badge>
        </div>
        {actionData?.ok && <Alert variant="success" title="Başarılı">{actionData.ok}</Alert>}
        {actionData?.error && <Alert variant="danger" title="Hata">{actionData.error}</Alert>}
        <Card>
          <CardBody>
            {data.revisions.length === 0 ? (
              <EmptyState title="Henüz revizyon talebi yok" description="Müşteriler proje revizyonu talep ettiğinde buradan yönetebilirsiniz." />
            ) : (
              <div className="space-y-4">
                {data.revisions.map((r) => (
                  <div key={r.revision.id} className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm text-[var(--color-primary)]">{r.projectCode}</span>
                        <span className="font-semibold text-sm">Revizyon #{r.revision.revisionNo}</span>
                        <span className="text-xs text-[var(--color-text-muted)]">({r.customerCode})</span>
                      </div>
                      <Badge variant={r.revision.status === "completed" ? "success" : "brand"}>
                        {r.revision.status}
                      </Badge>
                    </div>
                    <p className="text-sm whitespace-pre-wrap">{r.revision.requestNotes}</p>
                    <Form method="post" className="grid sm:grid-cols-3 gap-3 items-end pt-2 border-t border-[var(--color-border)]">
                      <input type="hidden" name="intent" value="update-revision" />
                      <input type="hidden" name="revisionId" value={r.revision.id} />
                      <Select
                        id={`rev-st-${r.revision.id}`}
                        name="status"
                        label="Durum"
                        defaultValue={r.revision.status}
                        options={[
                          { value: "requested", label: "Talep Edildi" },
                          { value: "in_progress", label: "İşlemde" },
                          { value: "completed", label: "Tamamlandı" },
                          { value: "rejected", label: "Reddedildi" },
                        ]}
                      />
                      <Textarea
                        id={`rev-note-${r.revision.id}`}
                        name="responseNotes"
                        label="Operatör Yanıtı"
                        rows={1}
                        defaultValue={r.revision.responseNotes ?? ""}
                      />
                      <Button type="submit" size="sm" loading={isSubmitting}>
                        Güncelle
                      </Button>
                    </Form>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    );
  }

  if (data.view === "ek-hizmetler") {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold">{title}</h2>
          <Link to="/yonetim/destek-paketleri" className="text-xs font-semibold text-[var(--color-primary)] hover:underline">
            Paket & Fiyat Yönetimine Git →
          </Link>
        </div>
        <Card>
          <CardBody>
            <Table
              rowKey={(r) => r.product.id}
              data={data.addons}
              emptyFallback={<EmptyState title="Tanımlı kurulum veya ek destek paketi yok" description="Hizmet & Paket Yönetimi üzerinden kurulum veya ek dakika paketi oluşturabilirsiniz." />}
              columns={[
                { key: "n", header: "Hizmet", render: (r) => r.product.name },
                { key: "cat", header: "Kategori", render: (r) => r.categoryName },
                { key: "p", header: "Fiyat", render: (r) => formatCurrencyTry(r.product.priceKurus) },
                { key: "a", header: "Durum", render: (r) => <Badge variant={r.product.isActive ? "success" : "neutral"}>{r.product.isActive ? "Aktif" : "Pasif"}</Badge> },
              ]}
            />
          </CardBody>
        </Card>
      </div>
    );
  }

  if (data.view === "abonelikler") {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold">{title}</h2>
          <Badge variant="brand">{data.subscriptions.length} Dönem Kaydı</Badge>
        </div>
        <Alert variant="info" title="Otomatik Kart Çekimi Yoktur">
          Aylık destek dönemleri yalnızca doğrulanmış ödemelerle aktif edilir; otomatik yenileme yapılmaz.
        </Alert>
        <Card>
          <CardBody>
            <Table
              rowKey={(r) => r.subscription.id}
              data={data.subscriptions}
              emptyFallback={<EmptyState title="Henüz aktif dönem kaydı yok" description="Doğrulanmış aylık teknik destek siparişleri sonrası dönem kayıtları burada listelenir." />}
              columns={[
                { key: "c", header: "Müşteri", render: (r) => <span className="font-mono text-[var(--color-primary)]">{r.customerCode}</span> },
                { key: "p", header: "Paket", render: (r) => r.productName },
                { key: "st", header: "Durum", render: (r) => <Badge variant="brand">{r.subscription.status}</Badge> },
                { key: "end", header: "Dönem Bitişi", render: (r) => formatDateTimeIstanbul(new Date(r.subscription.periodEndUtc).toISOString()) },
              ]}
            />
          </CardBody>
        </Card>
      </div>
    );
  }

  if (data.view === "bildirimler") {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold">{title}</h2>
          <Badge variant="neutral">{data.notifications.length} Kayıt</Badge>
        </div>
        {actionData?.ok && <Alert variant="success" title="Başarılı">{actionData.ok}</Alert>}
        {actionData?.error && <Alert variant="danger" title="Hata">{actionData.error}</Alert>}
        <Card>
          <CardBody>
            <Table
              rowKey={(r) => r.notification.id}
              data={data.notifications}
              emptyFallback={<EmptyState title="Henüz bildirim kaydı yok" description="E-posta veya sistem bildirimleri kaydedildiğinde burada listelenir." />}
              columns={[
                { key: "ch", header: "Kanal", render: (r) => r.notification.channel },
                { key: "tpl", header: "Şablon", render: (r) => <span className="font-mono text-xs">{r.notification.templateKey}</span> },
                { key: "u", header: "Kullanıcı", render: (r) => r.userEmail ?? "-" },
                { key: "att", header: "Deneme", render: (r) => `${r.notification.attemptCount}x${r.notification.errorCode ? ` (${r.notification.errorCode})` : ""}` },
                { key: "st", header: "Durum", render: (r) => <Badge variant={r.notification.status === "sent" ? "success" : "warning"}>{r.notification.status}</Badge> },
                { key: "dt", header: "Tarih", render: (r) => formatDateTimeIstanbul(new Date(r.notification.createdAt).toISOString()) },
                {
                  key: "act",
                  header: "İşlem",
                  render: (r) =>
                    r.notification.status !== "sent" ? (
                      <Form method="post">
                        <input type="hidden" name="intent" value="retry-notification" />
                        <input type="hidden" name="notificationId" value={r.notification.id} />
                        <Button type="submit" size="sm" variant="secondary" loading={isSubmitting}>
                          Yeniden Dene
                        </Button>
                      </Form>
                    ) : (
                      <span className="text-xs text-[var(--color-text-muted)]">Tamamlandı</span>
                    ),
                },
              ]}
            />
          </CardBody>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <EmptyState
        title={title}
        description="İlgili yönetim ekranı için sol menüyü kullanabilirsiniz."
      />
    </div>
  );
}
