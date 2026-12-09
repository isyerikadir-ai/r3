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
  Checkbox,
  EmptyState,
  Select,
  Table,
  Textarea,
} from "~/components/ui";
import { APPOINTMENT_STATUS_LABELS, TURKISH_WEEKDAYS } from "~/lib/domainLabels";
import { formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requireCustomerContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import {
  bookAppointmentForCustomer,
  cancelAppointmentByCustomer,
  getAvailableBookingSlots,
  listAvailabilityRules,
  listCustomerAppointments,
} from "~/server/repositories/appointmentRepository";
import { listCustomerTickets } from "~/server/repositories/supportRepository";
import { assertSameOrigin } from "~/server/services/security";

export function meta() {
  return buildPageMeta({
    title: "Müşteri Paneli · Randevularım",
    description: "AnyDesk uzaktan destek randevu takvimi (Europe/Istanbul).",
    path: "/panel/randevular",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireCustomerContext(request);
  const { db } = getLocalDatabase();

  const [availability, myAppointments, rules, myTickets] = await Promise.all([
    getAvailableBookingSlots(db, { daysAhead: 14 }),
    listCustomerAppointments(db, ctx.customer!.id),
    listAvailabilityRules(db),
    listCustomerTickets(db, ctx.customer!.id),
  ]);

  return {
    availability,
    myAppointments,
    rules,
    myTickets: myTickets.filter((t) => t.status !== "closed"),
    nowMs: Date.now(),
  };
}

export async function action({ request }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) {
    return { error: "Güvenlik doğrulaması başarısız (Origin hatası)." };
  }
  const ctx = await requireCustomerContext(request);
  const formData = await request.formData();
  const intent = String(formData.get("intent") || "");
  const { adapter, db } = getLocalDatabase();

  try {
    if (intent === "book") {
      const startUtcMs = Number(formData.get("startUtcMs") || 0);
      const ticketId = String(formData.get("ticketId") || "").trim() || null;
      const anydeskConsent = formData.get("anydeskConsent") === "on";
      const notes = String(formData.get("notes") || "");

      if (!Number.isFinite(startUtcMs) || startUtcMs <= 0) {
        return { error: "Lütfen geçerli bir randevu zamanı seçin." };
      }

      const booked = await bookAppointmentForCustomer(db, adapter, {
        customerId: ctx.customer!.id,
        userId: ctx.user.id,
        ticketId,
        startUtcMs,
        anydeskConsent,
        notes,
        request,
      });

      return { ok: `Randevunuz onaylandı: ${booked.appointmentCode}` };
    }

    if (intent === "cancel") {
      const appointmentId = String(formData.get("appointmentId") || "");
      await cancelAppointmentByCustomer(db, {
        appointmentId,
        customerId: ctx.customer!.id,
        userId: ctx.user.id,
        reason: "Müşteri panelinden iptal talebi",
        request,
      });
      return { ok: "Randevunuz iptal edildi ve saat dilimi yeniden açıldı." };
    }

    return { error: "Geçersiz işlem." };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Randevu işlemi başarısız." };
  }
}

export default function PanelRandevularPage() {
  const { availability, myAppointments, rules, myTickets, nowMs } = useLoaderData<typeof loader>();
  const actionData = useActionData<{ ok?: string; error?: string }>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[var(--color-text)]">
          Uzaktan Teknik Destek Randevuları (Europe/Istanbul)
        </h2>
        <p className="text-sm text-[var(--color-text-muted)]">
          Yalnızca açık, kapalı tutulmamış ve başka müşteri tarafından alınmamış uygun saat
          aralıkları listelenir. Randevu planlamak otomatik olarak destek dakikası tüketmez.
        </p>
      </div>

      {actionData?.ok && (
        <Alert variant="success" title="İşlem Başarılı">
          {actionData.ok}
        </Alert>
      )}
      {actionData?.error && (
        <Alert variant="danger" title="Randevu Oluşturulamadı">
          {actionData.error}
        </Alert>
      )}

      <Card>
        <CardHeader
          title="Haftalık Çalışma Saatleri (Europe/Istanbul)"
          description="Çarşamba, Perşembe ve Cuma 21:00–22:00 açık; diğer günler yönetici tarafından kararlaştırıldıkça güncellenir."
        />
        <CardBody className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
          {[1, 2, 3, 4, 5, 6, 0].map((dow) => {
            const rule = rules.find((r) => r.dayOfWeek === dow);
            const openLabel =
              rule?.isOpen && rule.startTimeTr && rule.endTimeTr
                ? `${rule.startTimeTr}–${rule.endTimeTr}`
                : "Henüz belirsiz / Kapalı";
            return (
              <div
                key={dow}
                className={`p-2.5 rounded-lg border ${
                  rule?.isOpen
                    ? "border-[var(--color-primary)] bg-[#1B1700]"
                    : "border-[var(--color-border)] bg-[var(--color-surface-elevated)] text-[var(--color-text-muted)]"
                }`}
              >
                <div className="font-semibold text-[var(--color-text)]">{TURKISH_WEEKDAYS[dow]}</div>
                <div className="mt-1">{openLabel}</div>
              </div>
            );
          })}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Yeni AnyDesk Destek Randevusu Oluştur"
          description={
            availability.enabled
              ? `Seçili randevu süresi: ${availability.durationMin} dakika (TSİ)`
              : "Yönetici ayarlarından randevu süresi tanımlandığında uygun slotlar açılır."
          }
        />
        <CardBody>
          {!availability.enabled ? (
            <Alert variant="warning" title="Randevu Süresi Henüz Kesinleştirilmedi">
              {availability.reason}
            </Alert>
          ) : availability.slots.length === 0 ? (
            <EmptyState
              title="Uygun randevu aralığı bulunamadı"
              description="Önümüzdeki 14 gün için tüm açık aralıklar dolu veya kapalıdır."
            />
          ) : (
            <Form method="post" className="space-y-4 max-w-2xl">
              <input type="hidden" name="intent" value="book" />
              <Select
                id="app-slot"
                name="startUtcMs"
                label="Uygun Tarih ve Saat (TSİ)"
                options={availability.slots.map((s) => ({
                  value: String(s.startUtcMs),
                  label: `${s.dateTr} · ${TURKISH_WEEKDAYS[s.dayOfWeekTr]} · ${s.timeLabelTr}`,
                }))}
              />

              <Select
                id="app-ticket"
                name="ticketId"
                label="İlişkili Destek Talebi (İsteğe bağlı)"
                options={[
                  { value: "", label: "Bağlı talep seçmeyin" },
                  ...myTickets.map((t) => ({
                    value: t.id,
                    label: `${t.ticketCode} — ${t.subject}`,
                  })),
                ]}
              />

              <Textarea
                id="app-notes"
                name="notes"
                label="Bağlantı Öncesi Kısa Not (İsteğe bağlı)"
                rows={2}
                placeholder="Örn: Windows 11 üzerinde Outlook SMTP kurulumu yapılacak."
              />

              <Checkbox
                id="app-consent"
                name="anydeskConsent"
                label="Randevu saatinde yalnızca teknik destek amacıyla AnyDesk üzerinden uzaktan bağlantı kurulmasına onay veriyorum."
                required
              />

              <Button type="submit" loading={isSubmitting}>
                Randevuyu Onayla
              </Button>
            </Form>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={`Randevularım (${myAppointments.length})`} />
        <CardBody>
          <Table
            rowKey={(r) => r.id}
            data={myAppointments}
            emptyFallback={
              <EmptyState
                title="Henüz randevunuz yok"
                description="Uygun zaman aralıkları açıldığında buradan randevu oluşturabilirsiniz."
              />
            }
            columns={[
              {
                key: "code",
                header: "Randevu No",
                render: (r) => <span className="font-mono text-[var(--color-primary)]">{r.appointmentCode ?? r.id.slice(0, 8)}</span>,
              },
              {
                key: "dt",
                header: "Başlangıç (TSİ)",
                render: (r) => formatDateTimeIstanbul(new Date(r.startUtc).toISOString()),
              },
              { key: "dur", header: "Süre", render: (r) => `${r.durationMin} dk` },
              {
                key: "st",
                header: "Durum",
                render: (r) => (
                  <Badge
                    variant={
                      r.status === "confirmed"
                        ? "success"
                        : r.status === "completed"
                          ? "brand"
                          : r.status.startsWith("cancelled")
                            ? "danger"
                            : "neutral"
                    }
                  >
                    {APPOINTMENT_STATUS_LABELS[r.status] ?? r.status}
                  </Badge>
                ),
              },
              {
                key: "act",
                header: "İşlem",
                render: (r) => {
                  const canCancel =
                    (r.status === "confirmed" || r.status === "pending") &&
                    new Date(r.startUtc).getTime() > nowMs;
                  return canCancel ? (
                    <Form method="post">
                      <input type="hidden" name="intent" value="cancel" />
                      <input type="hidden" name="appointmentId" value={r.id} />
                      <Button type="submit" size="sm" variant="danger">
                        İptal Et
                      </Button>
                    </Form>
                  ) : (
                    <span className="text-xs text-[var(--color-text-muted)]">—</span>
                  );
                },
              },
            ]}
          />
        </CardBody>
      </Card>
    </div>
  );
}
