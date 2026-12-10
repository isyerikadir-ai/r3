import { useRef, useState } from "react";
import {
  Form,
  useActionData,
  useLoaderData,
  useNavigation,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "react-router";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Input,
  Modal,
  Select,
  Table,
  Textarea,
} from "~/components/ui";
import { formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { hasPermission } from "~/server/auth/rbac";
import { requireManagementContext, requirePermission } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { listCustomers } from "~/server/repositories/customerRepository";
import { getSystemSettings } from "~/server/repositories/settingsRepository";
import {
  adjustSupportMinutesByAdmin,
  completeSupportSessionByStaff,
  grantSupportEntitlementByAdmin,
  listSupportOverviewForStaff,
  pauseOrResumeSupportSessionByStaff,
  startSupportSessionByStaff,
} from "~/server/repositories/supportMinutesRepository";
import { listTicketsForStaff } from "~/server/repositories/supportRepository";
import { assertSameOrigin } from "~/server/services/security";

export function meta() {
  return buildPageMeta({
    title: "Yönetim · Destek Oturumları ve 120 Dakika Hakları",
    description: "AnyDesk teknik çalışma oturumu sayacı, destek hakları ve dakika defteri.",
    path: "/yonetim/destek-dakikalari",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  const actor = await requireManagementContext(request);
  if (!hasPermission(actor.user.role, "manage_tickets")) {
    throw new Response("Destek oturumlarını görüntüleme yetkiniz yok.", { status: 403 });
  }

  const { db } = getLocalDatabase();
  const [overview, tickets, customerPage, settings] = await Promise.all([
    listSupportOverviewForStaff(db),
    listTicketsForStaff(db, {}),
    listCustomers(db, { pageSize: 100 }),
    getSystemSettings(db),
  ]);

  const verifiedCustomers = customerPage.rows.filter((c) => c.customerId && c.customerCode);
  const canManageMinutes = hasPermission(actor.user.role, "manage_support_minutes");

  return {
    ...overview,
    tickets,
    verifiedCustomers,
    canManageMinutes,
    settings,
  };
}

export async function action({ request }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) {
    return { error: "Origin doğrulaması başarısız." };
  }
  const formData = await request.formData();
  const intent = String(formData.get("intent") || "");
  const { adapter, db } = getLocalDatabase();

  try {
    if (
      intent === "start-session" ||
      intent === "pause-session" ||
      intent === "resume-session" ||
      intent === "complete-session"
    ) {
      const actor = await requirePermission(request, "manage_tickets");

      if (intent === "start-session") {
        const ticketId = String(formData.get("ticketId") || "");
        const channel = String(formData.get("channel") || "anydesk") as
          | "anydesk"
          | "whatsapp"
          | "other";
        const problemSummary = String(formData.get("problemSummary") || "");
        await startSupportSessionByStaff(db, {
          ticketId,
          channel,
          problemSummary,
          actorUserId: actor.user.id,
          actorRole: actor.user.role,
          request,
        });
        return { ok: "Teknik destek oturumu sunucu saatine göre başlatıldı." };
      }

      if (intent === "pause-session" || intent === "resume-session") {
        const sessionId = String(formData.get("sessionId") || "");
        await pauseOrResumeSupportSessionByStaff(db, {
          sessionId,
          action: intent === "pause-session" ? "pause" : "resume",
          actorUserId: actor.user.id,
          actorRole: actor.user.role,
          request,
        });
        return {
          ok: intent === "pause-session" ? "Oturum duraklatıldı." : "Oturum devam ettirildi.",
        };
      }

      if (intent === "complete-session") {
        const sessionId = String(formData.get("sessionId") || "");
        const resolutionSummary = String(formData.get("resolutionSummary") || "");
        const billMinutes = formData.get("billMinutes") === "on";
        const res = await completeSupportSessionByStaff(db, adapter, {
          sessionId,
          resolutionSummary,
          billMinutes,
          actorUserId: actor.user.id,
          actorRole: actor.user.role,
          request,
        });
        return {
          ok: `Oturum tamamlandı (${res.activeMinutes} dk aktif çalışma, düşülen: ${res.billedMinutes} dk).`,
        };
      }
    }

    if (intent === "grant-entitlement" || intent === "adjust-minutes") {
      // Yalnızca Admin rolü müşteri bazında dakika tanımlayabilir veya düzeltebilir
      const actor = await requirePermission(request, "manage_support_minutes");

      if (intent === "grant-entitlement") {
        const customerId = String(formData.get("customerId") || "");
        const totalMinutes = Number(formData.get("totalMinutes") || 120);
        const validDaysRaw = Number(formData.get("validDays") || 0);
        const reason = String(formData.get("reason") || "");
        await grantSupportEntitlementByAdmin(db, {
          customerId,
          totalMinutes,
          validDays: validDaysRaw > 0 ? validDaysRaw : null,
          reason,
          actorUserId: actor.user.id,
          actorRole: actor.user.role,
          request,
        });
        return { ok: `+${totalMinutes} dk destek hakkı tanımlandı ve audit loga işlendi.` };
      }

      if (intent === "adjust-minutes") {
        const customerId = String(formData.get("customerId") || "");
        const deltaMinutes = Number(formData.get("deltaMinutes") || 0);
        const reason = String(formData.get("reason") || "");
        await adjustSupportMinutesByAdmin(db, adapter, {
          customerId,
          deltaMinutes,
          reason,
          actorUserId: actor.user.id,
          actorRole: actor.user.role,
          request,
        });
        return { ok: `${deltaMinutes} dk dakika düzeltmesi uygulandı.` };
      }
    }

    return { error: "Geçersiz işlem." };
  } catch (err) {
    if (err instanceof Response) throw err;
    return { error: err instanceof Error ? err.message : "İşlem başarısız." };
  }
}

export default function YonetimDestekDakikalariPage() {
  const {
    sessions,
    openSessions,
    entitlementRows,
    usageRows,
    tickets,
    verifiedCustomers,
    canManageMinutes,
    settings,
  } = useLoaderData<typeof loader>();
  const actionData = useActionData<{ ok?: string; error?: string }>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";
  const adjustFormRef = useRef<HTMLFormElement>(null);
  const [confirmAdjust, setConfirmAdjust] = useState(false);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[var(--color-text)]">
          Destek Oturumları (AnyDesk) ve 120 Dakika Hak Yönetimi
        </h2>
        <p className="text-sm text-[var(--color-text-muted)]">
          Oturum süreleri sunucu saatine göre hesaplanır; aynı oturum ikinci kez ücretlendirilemez ve
          bakiye negatife düşemez.
        </p>
      </div>

      {actionData?.ok && (
        <Alert variant="success" title="Başarılı">
          {actionData.ok}
        </Alert>
      )}
      {actionData?.error && (
        <Alert variant="danger" title="İşlem Başarısız">
          {actionData.error}
        </Alert>
      )}

      {openSessions.length > 0 && (
        <Alert variant="warning" title={`Açık Kalan Teknik Destek Oturumları (${openSessions.length})`}>
          {openSessions
            .map((s) => `${s.ticketCode} (${s.customerCode} · ${s.session.status === "paused" ? "Duraklatılmış" : "Aktif"})`)
            .join(" | ")}{" "}
          — Tarayıcı kapansa dahi sunucu zaman damgası korunur; tamamlamak için aşağıdaki tablodan
          &ldquo;Bitir &amp; Süreyi Kaydet&rdquo; işlemini kullanabilirsiniz.
        </Alert>
      )}

      <Card>
        <CardHeader
          title="Yeni Teknik Destek Oturumu Başlat"
          description="Süre sunucu zaman damgasıyla ölçülür; otomatik dakika düşümü sistem ayarlarından kontrol edilir."
        />
        <CardBody>
          {tickets.length === 0 ? (
            <Alert variant="info" title="Açık Talep Yok">
              Oturum başlatmak için önce bir müşteri destek talebi bulunmalıdır.
            </Alert>
          ) : (
            <Form method="post" className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
              <input type="hidden" name="intent" value="start-session" />
              <Select
                id="ss-tk"
                name="ticketId"
                label="Destek Talebi"
                options={tickets.map((t) => ({
                  value: t.id,
                  label: `${t.ticketCode} — ${t.customerCode} (${t.subject})`,
                }))}
              />
              <Select
                id="ss-ch"
                name="channel"
                label="Kanal"
                options={[
                  { value: "anydesk", label: "AnyDesk" },
                  { value: "whatsapp", label: "WhatsApp (Manuel)" },
                  { value: "other", label: "Diğer Teknik Çalışma" },
                ]}
              />
              <Input
                id="ss-sum"
                name="problemSummary"
                label="Çalışma Özeti"
                placeholder="Örn: Outlook SMTP ayarı"
              />
              <Button type="submit" loading={isSubmitting}>
                Oturumu Başlat
              </Button>
            </Form>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={`Destek Oturumları (${sessions.length})`} />
        <CardBody>
          <Table
            rowKey={(r) => r.session.id}
            data={sessions}
            emptyFallback={
              <EmptyState
                title="Henüz teknik destek oturumu yok"
                description="Oturum başlatıldığında duraklatma, devam ettirme ve bitirme işlemleri buradan yapılır."
              />
            }
            columns={[
              {
                key: "tk",
                header: "Talep / Müşteri",
                render: (r) => (
                  <div className="text-xs">
                    <div className="font-mono text-[var(--color-primary)]">
                      {r.ticketCode} · {r.customerCode}
                    </div>
                    <div>{r.customerName}</div>
                  </div>
                ),
              },
              {
                key: "ch",
                header: "Kanal",
                render: (r) => (r.session.channel === "anydesk" ? "AnyDesk" : r.session.channel),
              },
              {
                key: "dt",
                header: "Başlangıç (TSİ)",
                render: (r) => formatDateTimeIstanbul(new Date(r.session.startedAtUtc).toISOString()),
              },
              {
                key: "min",
                header: "Çalışma / Düşülen",
                render: (r) => `${r.session.activeMinutes} dk / ${r.session.billedMinutes} dk`,
              },
              {
                key: "st",
                header: "Durum",
                render: (r) => (
                  <Badge variant={r.session.status === "completed" ? "success" : "brand"}>
                    {r.session.status}
                  </Badge>
                ),
              },
              {
                key: "ctrl",
                header: "Oturum Kontrolü",
                render: (r) =>
                  r.session.status !== "completed" ? (
                    <div className="flex flex-wrap gap-2">
                      {r.session.status === "active" ? (
                        <Form method="post">
                          <input type="hidden" name="intent" value="pause-session" />
                          <input type="hidden" name="sessionId" value={r.session.id} />
                          <Button type="submit" size="sm" variant="outline">
                            Duraklat
                          </Button>
                        </Form>
                      ) : (
                        <Form method="post">
                          <input type="hidden" name="intent" value="resume-session" />
                          <input type="hidden" name="sessionId" value={r.session.id} />
                          <Button type="submit" size="sm" variant="outline">
                            Devam Et
                          </Button>
                        </Form>
                      )}
                      <Form method="post" className="flex items-center gap-2">
                        <input type="hidden" name="intent" value="complete-session" />
                        <input type="hidden" name="sessionId" value={r.session.id} />
                        <label className="text-[11px] flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            name="billMinutes"
                            defaultChecked={settings.sessionAutoDeductOnComplete}
                          />
                          <span>Bakiyeden Düş</span>
                        </label>
                        <Button type="submit" size="sm">
                          Bitir
                        </Button>
                      </Form>
                    </div>
                  ) : (
                    <span className="text-xs text-[var(--color-text-muted)]">
                      {r.session.billingSettled ? "Ücretlendirildi (İdempotent)" : "Ücretsiz / Düşülmedi"}
                    </span>
                  ),
              },
            ]}
          />
        </CardBody>
      </Card>

      {canManageMinutes ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader
              title="Müşteriye Destek Hakkı Tanımla (Admin)"
              description="Shopier onayı olmadan yalnızca gerekçesiyle audit kaydına alınan yetkilendirmeler hak açar."
            />
            <CardBody>
              <Form method="post" className="space-y-3">
                <input type="hidden" name="intent" value="grant-entitlement" />
                <Select
                  id="gr-cust"
                  name="customerId"
                  label="Müşteri"
                  options={verifiedCustomers.map((c) => ({
                    value: c.customerId!,
                    label: `${c.customerCode} — ${c.name}`,
                  }))}
                />
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    id="gr-min"
                    name="totalMinutes"
                    type="number"
                    label="Dakika Miktarı"
                    defaultValue={String(settings.baseSupportMinutes)}
                    required
                  />
                  <Input
                    id="gr-days"
                    name="validDays"
                    type="number"
                    label="Geçerlilik (Gün, 0=Süresiz)"
                    defaultValue="30"
                  />
                </div>
                <Textarea
                  id="gr-rsn"
                  name="reason"
                  label="Yetkilendirme Gerekçesi (En az 5 karakter)"
                  required
                  rows={2}
                  placeholder="Örn: Yönetici onaylı aylık 120 dk destek paketi açılışı"
                />
                <Button type="submit" loading={isSubmitting}>
                  Destek Hakkı Tanımla
                </Button>
              </Form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Dakika Düzeltmesi Uygula (Admin)"
              description="Negatif düşümlerde bakiye kesinlikle eksiye düşemez; tüm işlemler audit loga yazılır."
            />
            <CardBody>
              <Form ref={adjustFormRef} method="post" className="space-y-3">
                <input type="hidden" name="intent" value="adjust-minutes" />
                <Select
                  id="adj-cust"
                  name="customerId"
                  label="Müşteri"
                  options={verifiedCustomers.map((c) => ({
                    value: c.customerId!,
                    label: `${c.customerCode} — ${c.name}`,
                  }))}
                />
                <Input
                  id="adj-delta"
                  name="deltaMinutes"
                  type="number"
                  label="Dakika Değişimi (+ ekleme veya - düşme)"
                  required
                  placeholder="-15 veya 30"
                />
                <Textarea
                  id="adj-rsn"
                  name="reason"
                  label="Düzeltme Gerekçesi (Audit Log)"
                  required
                  rows={2}
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSubmitting}
                  onClick={() => setConfirmAdjust(true)}
                >
                  Dakika Düzeltmesini Uygula
                </Button>
              </Form>
            </CardBody>
          </Card>
        </div>
      ) : (
        <Alert variant="info" title="Support Rolü Sınırı">
          Support personeli destek oturumlarını yönetebilir; ancak yeni destek hakkı tanımlama ve
          dakika düzeltme işlemleri yalnızca Admin rolüne aittir.
        </Alert>
      )}

      <Card>
        <CardHeader title={`Tanımlı Müşteri Hakları (${entitlementRows.length}) · Hareketler (${usageRows.length})`} />
        <CardBody className="space-y-6">
          <Table
            rowKey={(r) => r.entitlement.id}
            data={entitlementRows}
            emptyFallback={
              <EmptyState
                title="Henüz tanımlı destek hakkı yok"
                description="Doğrulanmış sipariş veya yönetici yetkilendirmesi sonrası burada görünür."
              />
            }
            columns={[
              {
                key: "cust",
                header: "Müşteri",
                render: (r) => (
                  <span className="font-mono text-[var(--color-primary)]">
                    {r.customerCode} ({r.customerName})
                  </span>
                ),
              },
              { key: "tot", header: "Toplam", render: (r) => `${r.entitlement.totalMinutes} dk` },
              { key: "use", header: "Kullanılan", render: (r) => `${r.entitlement.usedMinutes} dk` },
              {
                key: "rem",
                header: "Kalan",
                render: (r) => `${Math.max(0, r.entitlement.totalMinutes - r.entitlement.usedMinutes)} dk`,
              },
              {
                key: "src",
                header: "Kaynak / Gerekçe",
                render: (r) => (
                  <span className="text-xs text-[var(--color-text-muted)]">
                    {r.entitlement.pokOrderId ? "Doğrulanmış Sipariş" : r.entitlement.grantedReason ?? "Yönetici"}
                  </span>
                ),
              },
              {
                key: "st",
                header: "Durum",
                render: (r) => <Badge variant={r.entitlement.status === "active" ? "success" : "neutral"}>{r.entitlement.status}</Badge>,
              },
            ]}
          />
        </CardBody>
      </Card>

      <Modal
        open={confirmAdjust}
        onClose={() => setConfirmAdjust(false)}
        title="Dakika Düzeltmesini Onayla"
        description="Bu işlem müşterinin destek dakikası hareket defterine ve audit loga kalıcı olarak işlenir."
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setConfirmAdjust(false)}>
              Vazgeç
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                setConfirmAdjust(false);
                adjustFormRef.current?.requestSubmit();
              }}
            >
              Onayla ve Uygula
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--color-text-muted)]">
          Girdiğiniz dakika değişimini müşterinin destek bakiyesine uygulamak istediğinizden emin
          misiniz?
        </p>
      </Modal>
    </div>
  );
}
