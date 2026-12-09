import {
  Form,
  Link,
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
  Select,
  Table,
  Textarea,
} from "~/components/ui";
import { APPOINTMENT_STATUS_LABELS } from "~/lib/domainLabels";
import { formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requirePermission } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import type { AppointmentStatus } from "~/server/db/schema";
import {
  createAppointmentByStaff,
  istanbulLocalToUtcMs,
  listAppointmentsForStaff,
  updateAppointmentByStaff,
} from "~/server/repositories/appointmentRepository";
import { listCustomers } from "~/server/repositories/customerRepository";
import { assertSameOrigin } from "~/server/services/security";

export function meta() {
  return buildPageMeta({
    title: "Yönetim · Randevu Takvimi",
    description: "AnyDesk uzaktan destek randevu yönetimi (Europe/Istanbul).",
    path: "/yonetim/randevular",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  await requirePermission(request, "manage_appointments");
  const { db } = getLocalDatabase();

  const [rows, customerPage] = await Promise.all([
    listAppointmentsForStaff(db),
    listCustomers(db, { pageSize: 100 }),
  ]);
  const verifiedCustomers = customerPage.rows.filter((c) => c.customerId && c.customerCode);

  return { rows, verifiedCustomers };
}

export async function action({ request }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) {
    return { error: "Origin doğrulaması başarısız." };
  }
  const actor = await requirePermission(request, "manage_appointments");
  const formData = await request.formData();
  const intent = String(formData.get("intent") || "");
  const { adapter, db } = getLocalDatabase();

  try {
    if (intent === "create") {
      const customerId = String(formData.get("customerId") || "").trim();
      const dateTr = String(formData.get("dateTr") || "").trim();
      const timeTr = String(formData.get("timeTr") || "").trim();
      const durationMin = Number(formData.get("durationMin") || 30) === 60 ? 60 : 30;
      const notes = String(formData.get("notes") || "");

      const startUtcMs = istanbulLocalToUtcMs(dateTr, timeTr);
      const created = await createAppointmentByStaff(db, adapter, {
        customerId,
        startUtcMs,
        durationMin,
        notes,
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        request,
      });
      return { ok: `Randevu oluşturuldu: ${created.appointmentCode}` };
    }

    if (intent === "update") {
      const appointmentId = String(formData.get("appointmentId") || "");
      const status = String(formData.get("status") || "") as AppointmentStatus;
      const notes = String(formData.get("notes") || "");
      await updateAppointmentByStaff(db, {
        appointmentId,
        status,
        notes,
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        request,
      });
      return { ok: "Randevu durumu güncellendi." };
    }

    return { error: "Geçersiz işlem." };
  } catch (err) {
    if (err instanceof Response) throw err;
    return { error: err instanceof Error ? err.message : "Randevu işlemi başarısız." };
  }
}

export default function YonetimRandevularPage() {
  const { rows, verifiedCustomers } = useLoaderData<typeof loader>();
  const actionData = useActionData<{ ok?: string; error?: string }>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--color-text)]">
            Randevu Takvimi (Europe/Istanbul)
          </h2>
          <p className="text-sm text-[var(--color-text-muted)]">
            Veritabanı seviyesinde atomik slot kilidiyle çakışmasız randevu yönetimi. İptal
            edilen randevuların saat aralığı yeniden boşa çıkar.
          </p>
        </div>
        <Link
          to="/yonetim/calisma-saatleri"
          className="inline-flex items-center px-4 py-2 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] text-sm font-semibold hover:brightness-95"
        >
          Çalışma Saatleri &amp; Kapalı Zamanlar
        </Link>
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

      <Card>
        <CardHeader title="Personel Tarafından Randevu Oluştur" />
        <CardBody>
          {verifiedCustomers.length === 0 ? (
            <Alert variant="warning" title="Müşteri Bulunamadı">
              Randevu oluşturmak için doğrulanmış müşteri hesabı gereklidir.
            </Alert>
          ) : (
            <Form method="post" className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
              <input type="hidden" name="intent" value="create" />
              <Select
                id="ap-cust"
                name="customerId"
                label="Müşteri"
                options={verifiedCustomers.map((c) => ({
                  value: c.customerId!,
                  label: `${c.customerCode} — ${c.name}`,
                }))}
              />
              <Input id="ap-dt" name="dateTr" type="date" label="Tarih (TSİ)" required />
              <Input id="ap-tm" name="timeTr" type="time" label="Başlangıç Saati (TSİ)" required />
              <Select
                id="ap-dur"
                name="durationMin"
                label="Süre"
                options={[
                  { value: "30", label: "30 dakika" },
                  { value: "60", label: "60 dakika" },
                ]}
              />
              <div className="sm:col-span-2 lg:col-span-3">
                <Textarea id="ap-notes" name="notes" label="Not (Opsiyonel)" rows={1} />
              </div>
              <Button type="submit" loading={isSubmitting}>
                Randevu Ekle
              </Button>
            </Form>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={`Tüm Randevular (${rows.length})`} />
        <CardBody>
          <Table
            rowKey={(r) => r.appointment.id}
            data={rows}
            emptyFallback={
              <EmptyState
                title="Henüz randevu kaydı yok"
                description="Müşteri veya personel randevu oluşturduğunda burada listelenir."
              />
            }
            columns={[
              {
                key: "code",
                header: "Randevu No",
                render: (r) => (
                  <span className="font-mono text-[var(--color-primary)]">
                    {r.appointment.appointmentCode ?? r.appointment.id.slice(0, 8)}
                  </span>
                ),
              },
              {
                key: "cust",
                header: "Müşteri",
                render: (r) => (
                  <div className="text-xs">
                    <div className="font-mono">{r.customerCode}</div>
                    <div>{r.customerName}</div>
                  </div>
                ),
              },
              {
                key: "dt",
                header: "Başlangıç (TSİ)",
                render: (r) => formatDateTimeIstanbul(new Date(r.appointment.startUtc).toISOString()),
              },
              { key: "dur", header: "Süre", render: (r) => `${r.appointment.durationMin} dk` },
              {
                key: "st",
                header: "Durum",
                render: (r) => (
                  <Badge
                    variant={
                      r.appointment.status === "confirmed"
                        ? "success"
                        : r.appointment.status === "completed"
                          ? "brand"
                          : r.appointment.status.startsWith("cancelled")
                            ? "danger"
                            : "neutral"
                    }
                  >
                    {APPOINTMENT_STATUS_LABELS[r.appointment.status] ?? r.appointment.status}
                  </Badge>
                ),
              },
              {
                key: "act",
                header: "Durum Değiştir",
                render: (r) => (
                  <Form method="post" className="flex items-center gap-2">
                    <input type="hidden" name="intent" value="update" />
                    <input type="hidden" name="appointmentId" value={r.appointment.id} />
                    <select
                      name="status"
                      defaultValue={r.appointment.status}
                      aria-label={`${r.appointment.appointmentCode ?? r.appointment.id} durumu`}
                      className="rounded border border-[var(--color-border)] bg-[var(--color-background)] px-2 py-1 text-xs"
                    >
                      {Object.entries(APPOINTMENT_STATUS_LABELS).map(([val, lbl]) => (
                        <option key={val} value={val}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                    <Button type="submit" size="sm" variant="outline">
                      Kaydet
                    </Button>
                  </Form>
                ),
              },
            ]}
          />
        </CardBody>
      </Card>
    </div>
  );
}
