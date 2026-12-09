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
  Checkbox,
  Input,
  Modal,
  Select,
  Textarea,
} from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";
import { requirePermission } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { getSystemSettings, updateSystemSettings } from "~/server/repositories/settingsRepository";
import { assertSameOrigin } from "~/server/services/security";

export function meta() {
  return buildPageMeta({
    title: "Yönetim · Sistem Ayarları",
    description: "POK.COM.TR genel platform, çalışma saatleri ve destek paketi ayarları.",
    path: "/yonetim/ayarlar",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  await requirePermission(request, "manage_settings");
  const { db } = getLocalDatabase();
  const settings = await getSystemSettings(db);
  return { settings };
}

export async function action({ request }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) {
    return { error: "Origin doğrulaması başarısız." };
  }
  const actor = await requirePermission(request, "manage_settings");
  const formData = await request.formData();

  const siteName = String(formData.get("siteName") || "").trim();
  const siteDescription = String(formData.get("siteDescription") || "").trim();
  const contactEmail = String(formData.get("contactEmail") || "").trim();
  const whatsappBusinessNumber = String(formData.get("whatsappBusinessNumber") || "").trim();
  const workingHoursNote = String(formData.get("workingHoursNote") || "").trim();
  const officialHolidaysNote = String(formData.get("officialHolidaysNote") || "").trim();
  const baseSupportMinutesRaw = Number(formData.get("baseSupportMinutes") || 120);
  const appointmentDurationStr = String(formData.get("appointmentDurationMin") || "").trim();
  const appointmentDurationMin =
    appointmentDurationStr === "30" ? 30 : appointmentDurationStr === "60" ? 60 : null;
  const minuteRolloverPolicy = String(formData.get("minuteRolloverPolicy") || "undecided") as
    | "undecided"
    | "no_rollover"
    | "rollover_limited";
  const noShowDeductionPolicy = String(formData.get("noShowDeductionPolicy") || "undecided") as
    | "undecided"
    | "no_deduction"
    | "deduct_slot";
  const whatsappDeductionPolicy = String(formData.get("whatsappDeductionPolicy") || "undecided") as
    | "undecided"
    | "no_deduction"
    | "technical_work_only";
  const extraSupportPricingNote = String(formData.get("extraSupportPricingNote") || "").trim();
  const sessionAutoDeductOnComplete = formData.get("sessionAutoDeductOnComplete") === "on";
  const defaultCurrency = String(formData.get("defaultCurrency") || "TRY").trim() || "TRY";
  const packagesVisible = formData.get("packagesVisible") === "on";
  const maintenanceMode = formData.get("maintenanceMode") === "on";

  if (!siteName) {
    return { error: "Site adı boş bırakılamaz." };
  }
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    return { error: "İletişim e-posta adresi geçersiz." };
  }
  if (!Number.isInteger(baseSupportMinutesRaw) || baseSupportMinutesRaw < 15 || baseSupportMinutesRaw > 10000) {
    return { error: "Destek paketi temel dakika miktarı 15 ile 10000 arasında tam sayı olmalıdır." };
  }
  if (appointmentDurationStr && appointmentDurationMin === null) {
    return { error: "Randevu süresi boş (kararsız), 30 veya 60 dakika olmalıdır." };
  }

  const { db } = getLocalDatabase();
  await updateSystemSettings(
    db,
    {
      siteName,
      siteDescription,
      contactEmail,
      whatsappBusinessNumber,
      workingHoursNote,
      officialHolidaysNote,
      baseSupportMinutes: baseSupportMinutesRaw,
      appointmentDurationMin,
      minuteRolloverPolicy,
      noShowDeductionPolicy,
      whatsappDeductionPolicy,
      extraSupportPricingNote,
      sessionAutoDeductOnComplete,
      defaultCurrency,
      packagesVisible,
      maintenanceMode,
    },
    { userId: actor.user.id, role: actor.user.role, request },
  );

  return { ok: "Sistem ayarları veritabanına kaydedildi ve audit kaydına eklendi." };
}

export default function YonetimAyarlarPage() {
  const { settings } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";
  const formRef = useRef<HTMLFormElement>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--color-text)]">Sistem Ayarları</h2>
          <p className="text-sm text-[var(--color-text-muted)]">
            Yalnızca Admin rolü ayarları güncelleyebilir. API anahtarları ve parolalar burada değil,
            environment secrets üzerinden yönetilir.
          </p>
        </div>
        <Badge variant={settings.maintenanceMode ? "warning" : "success"}>
          {settings.maintenanceMode ? "Bakım Modu Açık" : "Normal Çalışma"}
        </Badge>
      </div>

      {actionData?.error && (
        <Alert variant="danger" title="Kaydedilemedi">
          {actionData.error}
        </Alert>
      )}
      {actionData?.ok && (
        <Alert variant="success" title="Ayarlar Güncellendi">
          {actionData.ok}
        </Alert>
      )}

      <Alert variant="info" title="Gizli Bilgi ve Doğrulanmamış Bilgi Kuralı">
        Henüz belirlenmemiş kurumsal telefon, adres veya vergi numarası alanları sistem tarafından
        uydurulmaz; yalnızca sizin girdiğiniz değerler saklanır.
      </Alert>

      <Form ref={formRef} method="post" className="space-y-6">
        <Card>
          <CardHeader title="Genel Site ve İletişim Bilgileri" />
          <CardBody className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              id="siteName"
              name="siteName"
              label="Site Adı"
              required
              defaultValue={settings.siteName}
            />
            <Input
              id="defaultCurrency"
              name="defaultCurrency"
              label="Varsayılan Para Birimi"
              defaultValue={settings.defaultCurrency}
              hint="Varsayılan: TRY"
            />
            <div className="md:col-span-2">
              <Textarea
                id="siteDescription"
                name="siteDescription"
                label="Site Açıklaması"
                rows={2}
                placeholder="Yapılandırılmamış"
                defaultValue={settings.siteDescription}
              />
            </div>
            <Input
              id="contactEmail"
              name="contactEmail"
              type="email"
              label="İletişim E-postası"
              placeholder="Henüz yapılandırılmadı"
              defaultValue={settings.contactEmail}
            />
            <Input
              id="whatsappBusinessNumber"
              name="whatsappBusinessNumber"
              label="WhatsApp Business Numarası"
              placeholder="Henüz yapılandırılmadı (Aşama 6)"
              defaultValue={settings.whatsappBusinessNumber}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Destek, Randevu ve Çalışma Takvimi Parametreleri" />
          <CardBody className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              id="baseSupportMinutes"
              name="baseSupportMinutes"
              type="number"
              label="Aylık Destek Paketi Temel Dakika Miktarı"
              min={15}
              max={10000}
              defaultValue={String(settings.baseSupportMinutes)}
              hint="Ana destek paketi varsayılanı: 120 dakika (2 saat)"
            />
            <Select
              id="appointmentDurationMin"
              name="appointmentDurationMin"
              label="Varsayılan Randevu Slot Süresi"
              defaultValue={settings.appointmentDurationMin ? String(settings.appointmentDurationMin) : ""}
              options={[
                { value: "", label: "Henüz karara bağlanmadı (Randevu rezervasyonu kapalı)" },
                { value: "30", label: "30 dakika" },
                { value: "60", label: "60 dakika" },
              ]}
              hint="Kesinleştirilmeden boş bırakıldığında müşteri takvimi rezervasyona kapalı kalır."
            />
            <Select
              id="minuteRolloverPolicy"
              name="minuteRolloverPolicy"
              label="Kullanılmayan Dakika Devri"
              defaultValue={settings.minuteRolloverPolicy}
              options={[
                { value: "undecided", label: "Henüz karara bağlanmadı" },
                { value: "no_rollover", label: "Sonraki aya devretmez" },
                { value: "rollover_limited", label: "Kısmi / dönem içi devir" },
              ]}
            />
            <Select
              id="noShowDeductionPolicy"
              name="noShowDeductionPolicy"
              label="Randevuya Gelmeme (No-Show) Dakika Politikası"
              defaultValue={settings.noShowDeductionPolicy}
              options={[
                { value: "undecided", label: "Henüz karara bağlanmadı" },
                { value: "no_deduction", label: "Dakika düşülmez" },
                { value: "deduct_slot", label: "Randevu süresi kadar düşülür" },
              ]}
            />
            <Select
              id="whatsappDeductionPolicy"
              name="whatsappDeductionPolicy"
              label="WhatsApp Destek Süresi Düşüm Kuralı"
              defaultValue={settings.whatsappDeductionPolicy}
              options={[
                { value: "undecided", label: "Henüz karara bağlanmadı" },
                { value: "no_deduction", label: "WhatsApp görüşmelerinden düşülmez" },
                { value: "technical_work_only", label: "Yalnızca operatörün fiili teknik çalışma oturumunda düşülür" },
              ]}
            />
            <Input
              id="extraSupportPricingNote"
              name="extraSupportPricingNote"
              label="Ek 30/60 Dakika Ücretlendirme Politikası"
              placeholder="Henüz karara bağlanmadı"
              defaultValue={settings.extraSupportPricingNote}
            />
            <div className="md:col-span-2">
              <Checkbox
                id="sessionAutoDeductOnComplete"
                name="sessionAutoDeductOnComplete"
                label="Destek oturumu tamamlandığında fiili çalışma süresini otomatik düş (aksi halde yalnızca yönetici/onaylı işlemde düşülür)"
                defaultChecked={settings.sessionAutoDeductOnComplete}
              />
            </div>
            <Textarea
              id="workingHoursNote"
              name="workingHoursNote"
              label="Çalışma Saatleri (Europe/Istanbul)"
              rows={3}
              placeholder="Henüz yapılandırılmadı"
              defaultValue={settings.workingHoursNote}
            />
            <Textarea
              id="officialHolidaysNote"
              name="officialHolidaysNote"
              label="Resmî Tatil Günleri Notu"
              rows={3}
              placeholder="Henüz yapılandırılmadı"
              defaultValue={settings.officialHolidaysNote}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Görünürlük ve Bakım Durumu" />
          <CardBody className="space-y-4">
            <Checkbox
              id="packagesVisible"
              name="packagesVisible"
              label="Paketler herkese açık sayfada görünür olsun"
              defaultChecked={settings.packagesVisible}
            />
            <Checkbox
              id="maintenanceMode"
              name="maintenanceMode"
              label="Bakım modunu etkinleştir"
              defaultChecked={settings.maintenanceMode}
            />
            <div className="pt-2 flex flex-wrap gap-3">
              <Button
                type="button"
                variant="primary"
                disabled={isSubmitting}
                onClick={() => setConfirmOpen(true)}
              >
                {isSubmitting ? "Kaydediliyor..." : "Sistem Ayarlarını Kaydet"}
              </Button>
            </div>
          </CardBody>
        </Card>
      </Form>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Sistem Ayarlarını Güncelle"
        description="Yapılan değişiklikler veritabanına yazılır ve değiştirilemez audit log kaydı oluşturulur."
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setConfirmOpen(false)}>
              Vazgeç
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                setConfirmOpen(false);
                formRef.current?.requestSubmit();
              }}
            >
              Onayla ve Kaydet
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--color-text-muted)]">
          Site görünürlüğü, destek paketi dakika kotası ve bakım modu ayarlarını güncellemek
          üzeresiniz. Devam etmek istiyor musunuz?
        </p>
      </Modal>
    </div>
  );
}
