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
  Checkbox,
  EmptyState,
  Input,
  Table,
} from "~/components/ui";
import { TURKISH_WEEKDAYS } from "~/lib/domainLabels";
import { formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requirePermission } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import {
  createBlockedSlot,
  deleteBlockedSlot,
  istanbulLocalToUtcMs,
  listAvailabilityRules,
  listBlockedSlots,
  updateAvailabilityRule,
} from "~/server/repositories/appointmentRepository";
import { getSystemSettings } from "~/server/repositories/settingsRepository";
import { assertSameOrigin } from "~/server/services/security";

export function meta() {
  return buildPageMeta({
    title: "Yönetim · Çalışma Saatleri ve Kapalı Zamanlar",
    description: "Europe/Istanbul haftalık destek saatleri ve kapalı tarih/saat yönetimi.",
    path: "/yonetim/calisma-saatleri",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  await requirePermission(request, "manage_appointments");
  const { db } = getLocalDatabase();
  const [rules, blocks, settings] = await Promise.all([
    listAvailabilityRules(db),
    listBlockedSlots(db),
    getSystemSettings(db),
  ]);
  return { rules, blocks, appointmentDurationMin: settings.appointmentDurationMin };
}

export async function action({ request }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) {
    return { error: "Origin doğrulaması başarısız." };
  }
  const actor = await requirePermission(request, "manage_appointments");
  const formData = await request.formData();
  const intent = String(formData.get("intent") || "");
  const { db } = getLocalDatabase();

  try {
    if (intent === "update-rule") {
      const dayOfWeek = Number(formData.get("dayOfWeek"));
      const isOpen = formData.get("isOpen") === "on";
      const startTimeTr = String(formData.get("startTimeTr") || "").trim() || null;
      const endTimeTr = String(formData.get("endTimeTr") || "").trim() || null;
      await updateAvailabilityRule(db, {
        dayOfWeek,
        isOpen,
        startTimeTr,
        endTimeTr,
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        request,
      });
      return { ok: `${TURKISH_WEEKDAYS[dayOfWeek] ?? "Gün"} çalışma kuralı güncellendi.` };
    }

    if (intent === "block-slot") {
      const dateTr = String(formData.get("dateTr") || "").trim();
      const startTimeTr = String(formData.get("startTimeTr") || "").trim();
      const endTimeTr = String(formData.get("endTimeTr") || "").trim();
      const reason = String(formData.get("reason") || "");

      const startUtcMs = istanbulLocalToUtcMs(dateTr, startTimeTr);
      const endUtcMs = istanbulLocalToUtcMs(dateTr, endTimeTr);
      await createBlockedSlot(db, {
        startUtcMs,
        endUtcMs,
        reason,
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        request,
      });
      return { ok: "Seçilen zaman aralığı randevuya kapatıldı." };
    }

    if (intent === "delete-block") {
      const blockId = String(formData.get("blockId") || "");
      await deleteBlockedSlot(db, {
        blockId,
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        request,
      });
      return { ok: "Kapalı zaman kaydı kaldırıldı." };
    }

    return { error: "Geçersiz işlem." };
  } catch (err) {
    if (err instanceof Response) throw err;
    return { error: err instanceof Error ? err.message : "İşlem başarısız." };
  }
}

export default function YonetimCalismaSaatleriPage() {
  const { rules, blocks, appointmentDurationMin } = useLoaderData<typeof loader>();
  const actionData = useActionData<{ ok?: string; error?: string }>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  const orderedDays = [1, 2, 3, 4, 5, 6, 0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--color-text)]">
            Çalışma Saatleri ve Kapalı Zamanlar (Europe/Istanbul)
          </h2>
          <p className="text-sm text-[var(--color-text-muted)]">
            Başlangıçta Çarşamba, Perşembe ve Cuma 21:00–22:00 açık; Pazartesi, Salı, Cumartesi ve
            Pazar henüz kesinleştirilmediği için kapalıdır.
          </p>
        </div>
        <Badge variant={appointmentDurationMin ? "success" : "warning"}>
          {appointmentDurationMin
            ? `Slot Süresi: ${appointmentDurationMin} dk`
            : "Slot Süresi Henüz Kararlaştırılmadı"}
        </Badge>
      </div>

      {!appointmentDurationMin && (
        <Alert variant="warning" title="Randevu Süresi Sistem Ayarlarından Seçilmelidir">
          Randevu slot süresi (30/60 dk) henüz kesinleştirilmediği için müşteriler randevu alamaz.
          Yalnızca Admin rolü{" "}
          <Link to="/yonetim/ayarlar" className="underline font-semibold">
            Sistem Ayarları
          </Link>{" "}
          üzerinden slot süresini belirleyebilir.
        </Alert>
      )}

      {actionData?.ok && (
        <Alert variant="success" title="Güncellendi">
          {actionData.ok}
        </Alert>
      )}
      {actionData?.error && (
        <Alert variant="danger" title="Hata">
          {actionData.error}
        </Alert>
      )}

      <Card>
        <CardHeader title="Haftalık Çalışma Saatleri" />
        <CardBody className="space-y-3">
          {orderedDays.map((dow) => {
            const rule = rules.find((r) => r.dayOfWeek === dow);
            return (
              <Form
                key={dow}
                method="post"
                className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end p-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)]"
              >
                <input type="hidden" name="intent" value="update-rule" />
                <input type="hidden" name="dayOfWeek" value={String(dow)} />
                <div className="sm:col-span-3">
                  <div className="font-semibold text-sm">{TURKISH_WEEKDAYS[dow]}</div>
                  <div className="text-xs text-[var(--color-text-muted)]">
                    {rule?.isOpen ? "Açık" : "Kararsız / Kapalı"}
                  </div>
                </div>
                <div className="sm:col-span-2 pb-1">
                  <Checkbox
                    id={`open-${dow}`}
                    name="isOpen"
                    label="Açık"
                    defaultChecked={Boolean(rule?.isOpen)}
                  />
                </div>
                <div className="sm:col-span-3">
                  <Input
                    id={`start-${dow}`}
                    name="startTimeTr"
                    type="time"
                    label="Başlangıç (TSİ)"
                    defaultValue={rule?.startTimeTr ?? ""}
                  />
                </div>
                <div className="sm:col-span-3">
                  <Input
                    id={`end-${dow}`}
                    name="endTimeTr"
                    type="time"
                    label="Bitiş (TSİ)"
                    defaultValue={rule?.endTimeTr ?? ""}
                  />
                </div>
                <div className="sm:col-span-1">
                  <Button type="submit" size="sm" loading={isSubmitting}>
                    Kaydet
                  </Button>
                </div>
              </Form>
            );
          })}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Belirli Tarih / Saat Aralığını Kapat (Blocked Slots)" />
        <CardBody className="space-y-4">
          <Form method="post" className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <input type="hidden" name="intent" value="block-slot" />
            <Input id="bl-dt" name="dateTr" type="date" label="Tarih (TSİ)" required />
            <Input id="bl-st" name="startTimeTr" type="time" label="Başlangıç" required />
            <Input id="bl-en" name="endTimeTr" type="time" label="Bitiş" required />
            <Input id="bl-rsn" name="reason" label="Neden" placeholder="Örn: Resmî tatil / bakım" />
            <Button type="submit" variant="danger" loading={isSubmitting}>
              Aralığı Kapat
            </Button>
          </Form>

          <Table
            rowKey={(b) => b.id}
            data={blocks}
            emptyFallback={
              <EmptyState
                title="Kapatılmış tarih veya saat aralığı yok"
                description="Yukarıdaki formdan tatil veya özel kapalı saat ekleyebilirsiniz."
              />
            }
            columns={[
              {
                key: "st",
                header: "Başlangıç (TSİ)",
                render: (b) => formatDateTimeIstanbul(new Date(b.startUtc).toISOString()),
              },
              {
                key: "en",
                header: "Bitiş (TSİ)",
                render: (b) => formatDateTimeIstanbul(new Date(b.endUtc).toISOString()),
              },
              { key: "rsn", header: "Neden", render: (b) => b.reason ?? "—" },
              {
                key: "del",
                header: "Kaldır",
                render: (b) => (
                  <Form method="post">
                    <input type="hidden" name="intent" value="delete-block" />
                    <input type="hidden" name="blockId" value={b.id} />
                    <Button type="submit" size="sm" variant="ghost">
                      Kaldır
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
