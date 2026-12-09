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
  Input,
  Select,
  Textarea,
} from "~/components/ui";
import { PUBLIC_INQUIRY_STATUS_LABELS, TICKET_CATEGORY_LABELS } from "~/lib/domainLabels";
import { formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requirePermission } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import type { PublicInquiryStatus } from "~/server/db/schema";
import { listCustomers } from "~/server/repositories/customerRepository";
import { getSystemSettings } from "~/server/repositories/settingsRepository";
import {
  createPublicInquiry,
  listPublicInquiriesForStaff,
  listTicketsForStaff,
  managePublicInquiryByStaff,
  matchWhatsappConversationByStaff,
} from "~/server/repositories/supportRepository";
import { assertSameOrigin } from "~/server/services/security";

export function meta() {
  return buildPageMeta({
    title: "Yönetim · WhatsApp ve Misafir Talepleri",
    description: "Manuel WhatsApp Business eşleştirme ve ücretsiz misafir destek yönetimi.",
    path: "/yonetim/whatsapp-talepleri",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  await requirePermission(request, "manage_tickets");
  const { db } = getLocalDatabase();

  const [customerPage, tickets, inquiries, settings] = await Promise.all([
    listCustomers(db, { pageSize: 100 }),
    listTicketsForStaff(db, {}),
    listPublicInquiriesForStaff(db),
    getSystemSettings(db),
  ]);

  const verifiedCustomers = customerPage.rows.filter((c) => c.customerId && c.customerCode);

  return {
    verifiedCustomers,
    tickets,
    inquiries,
    whatsappNumber: settings.whatsappBusinessNumber || null,
  };
}

export async function action({ request }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) {
    return { error: "Origin doğrulaması başarısız." };
  }
  const actor = await requirePermission(request, "manage_tickets");
  const formData = await request.formData();
  const intent = String(formData.get("intent") || "");
  const { adapter, db } = getLocalDatabase();

  try {
    if (intent === "match-whatsapp") {
      const customerId = String(formData.get("customerId") || "").trim();
      const existingTicketId = String(formData.get("existingTicketId") || "").trim() || null;
      const whatsappContactRef = String(formData.get("whatsappContactRef") || "");
      const operatorNotes = String(formData.get("operatorNotes") || "");
      const category = String(formData.get("category") || "technical_support");
      const subject = String(formData.get("subject") || "");
      const description = String(formData.get("description") || "");

      const res = await matchWhatsappConversationByStaff(db, adapter, {
        customerId,
        existingTicketId,
        whatsappContactRef,
        operatorNotes,
        category,
        subject,
        description,
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        request,
      });
      return {
        ok: res.created
          ? `WhatsApp görüşmesi için yeni destek kaydı oluşturuldu: ${res.ticketCode}`
          : `WhatsApp görüşmesi mevcut ${res.ticketCode} talebine bağlandı.`,
      };
    }

    if (intent === "whatsapp-guest-inquiry") {
      const fullName = String(formData.get("fullName") || "");
      const email = String(formData.get("email") || "");
      const whatsappContactRef = String(formData.get("whatsappContactRef") || "");
      const category = String(formData.get("category") || "general_inquiry");
      const subject = String(formData.get("subject") || "");
      const message = String(formData.get("message") || "");

      const created = await createPublicInquiry(db, adapter, {
        fullName,
        email,
        category,
        subject,
        message,
        source: "whatsapp_manual",
        whatsappContactRef,
        request,
      });
      return {
        ok: `Ücretsiz WhatsApp misafir talebi kaydedildi: ${created.inquiryCode}`,
      };
    }

    if (intent === "manage-inquiry") {
      const inquiryId = String(formData.get("inquiryId") || "");
      const status = String(formData.get("status") || "in_progress") as PublicInquiryStatus;
      const staffReply = String(formData.get("staffReply") || "");
      const internalNote = String(formData.get("internalNote") || "");
      const matchCustomerId = String(formData.get("matchCustomerId") || "").trim() || null;
      const convertToCustomerTicket = formData.get("convertToCustomerTicket") === "on";

      await managePublicInquiryByStaff(db, adapter, {
        inquiryId,
        status,
        staffReply,
        internalNote,
        matchCustomerId,
        convertToCustomerTicket,
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        request,
      });
      return { ok: "Misafir destek kaydı güncellendi." };
    }

    return { error: "Geçersiz işlem." };
  } catch (err) {
    if (err instanceof Response) throw err;
    return { error: err instanceof Error ? err.message : "İşlem başarısız." };
  }
}

export default function YonetimWhatsappTalepleriPage() {
  const { verifiedCustomers, tickets, inquiries, whatsappNumber } =
    useLoaderData<typeof loader>();
  const actionData = useActionData<{ ok?: string; error?: string }>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--color-text)]">
            Manuel WhatsApp Business ve Misafir Talep Yönetimi
          </h2>
          <p className="text-sm text-[var(--color-text-muted)]">
            Meta Cloud API veya otomatik mesajlaşma aktif değildir. WhatsApp üzerinden gelen
            talepler operatör tarafından manuel eşleştirilir veya misafir ön talebi olarak kaydedilir.
          </p>
        </div>
        <Badge variant={whatsappNumber ? "success" : "warning"}>
          {whatsappNumber ? `WhatsApp No: ${whatsappNumber}` : "WhatsApp Numarası Yapılandırılmadı"}
        </Badge>
      </div>

      {actionData?.ok && (
        <Alert variant="success" title="Kaydedildi">
          {actionData.ok}
        </Alert>
      )}
      {actionData?.error && (
        <Alert variant="danger" title="İşlem Başarısız">
          {actionData.error}
        </Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader
            title="Doğrulanmış Müşteriyle WhatsApp Eşleştir"
            description="Müşteri hesabına yeni talep açar veya mevcut talebe operatör notuyla bağlar; otomatik dakika düşmez."
          />
          <CardBody>
            {verifiedCustomers.length === 0 ? (
              <Alert variant="warning" title="Müşteri Bulunamadı">
                Eşleştirme için doğrulanmış müşteri hesabı gereklidir.
              </Alert>
            ) : (
              <Form method="post" className="space-y-3">
                <input type="hidden" name="intent" value="match-whatsapp" />
                <Select
                  id="wa-cust"
                  name="customerId"
                  label="Müşteri Hesabı"
                  options={verifiedCustomers.map((c) => ({
                    value: c.customerId!,
                    label: `${c.customerCode} — ${c.name} (${c.email})`,
                  }))}
                />
                <Select
                  id="wa-existing"
                  name="existingTicketId"
                  label="Mevcut Talebe Bağla (Boş bırakılırsa yeni talep açılır)"
                  options={[
                    { value: "", label: "Yeni WhatsApp Talebi Oluştur" },
                    ...tickets.map((t) => ({
                      value: t.id,
                      label: `${t.ticketCode} — ${t.customerCode} (${t.subject})`,
                    })),
                  ]}
                />
                <Input
                  id="wa-ref"
                  name="whatsappContactRef"
                  label="WhatsApp İletişim Referansı / Görüşme Etiketi"
                  required
                  placeholder="Örn: WA-Gorusme-1405 veya maskeli numara"
                />
                <Select
                  id="wa-cat"
                  name="category"
                  label="Kategori"
                  options={Object.entries(TICKET_CATEGORY_LABELS).map(([value, label]) => ({
                    value,
                    label,
                  }))}
                />
                <Input
                  id="wa-sub"
                  name="subject"
                  label="Konu (Yeni talep açılıyorsa)"
                  placeholder="Örn: iPhone IMAP kurulum sorusu"
                />
                <Textarea
                  id="wa-desc"
                  name="description"
                  label="Müşteri Sorunu Özeti (Yeni talep açılıyorsa)"
                  rows={2}
                />
                <Textarea
                  id="wa-op"
                  name="operatorNotes"
                  label="Kısa Operatör Notu (Zorunlu)"
                  required
                  rows={2}
                  placeholder="WhatsApp görüşme özeti..."
                />
                <Button type="submit" loading={isSubmitting}>
                  WhatsApp Görüşmesini Kaydet / Eşleştir
                </Button>
              </Form>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Üyeliksiz WhatsApp Misafir Kaydı Ekle"
            description="Henüz POK hesabı olmayan kişinin WhatsApp sorusunu ayrı misafir kaydına alır."
          />
          <CardBody>
            <Form method="post" className="space-y-3">
              <input type="hidden" name="intent" value="whatsapp-guest-inquiry" />
              <Input id="wg-name" name="fullName" label="Ad Soyad" required />
              <Input id="wg-mail" name="email" type="email" label="E-posta" required />
              <Input
                id="wg-ref"
                name="whatsappContactRef"
                label="WhatsApp Referansı"
                placeholder="Örn: +90 5xx *** xx xx"
              />
              <Select
                id="wg-cat"
                name="category"
                label="Kategori"
                options={Object.entries(TICKET_CATEGORY_LABELS).map(([value, label]) => ({
                  value,
                  label,
                }))}
              />
              <Input id="wg-sub" name="subject" label="Konu" required />
              <Textarea id="wg-msg" name="message" label="Görüşme Özeti (En az 10 krk)" required rows={3} />
              <Button type="submit" variant="outline" loading={isSubmitting}>
                Misafir WhatsApp Kaydı Oluştur
              </Button>
            </Form>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title={`Ücretsiz Misafir Talepleri Yanıt & Eşleştirme (${inquiries.length})`} />
        <CardBody className="space-y-4">
          {inquiries.length === 0 ? (
            <EmptyState
              title="Bekleyen misafir talebi yok"
              description="İletişim formundan veya manuel WhatsApp misafir kaydından gelen talepler burada yönetilir."
            />
          ) : (
            inquiries.map((inq) => (
              <div
                key={inq.id}
                className="p-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-elevated)] space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-[var(--color-primary)]">{inq.inquiryCode}</span>
                    <span className="font-semibold text-sm">{inq.subject}</span>
                    <Badge variant="neutral">{inq.source}</Badge>
                  </div>
                  <Badge variant={inq.status === "resolved" ? "success" : "brand"}>
                    {PUBLIC_INQUIRY_STATUS_LABELS[inq.status] ?? inq.status}
                  </Badge>
                </div>

                <div className="text-xs text-[var(--color-text-muted)]">
                  Gönderen: {inq.fullName} ({inq.email}) ·{" "}
                  {formatDateTimeIstanbul(new Date(inq.createdAt).toISOString())}
                </div>
                <p className="text-sm">{inq.message}</p>

                <Form method="post" className="grid sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--color-border)]">
                  <input type="hidden" name="intent" value="manage-inquiry" />
                  <input type="hidden" name="inquiryId" value={inq.id} />
                  <Select
                    id={`inq-st-${inq.id}`}
                    name="status"
                    label="Durum"
                    defaultValue={inq.status}
                    options={Object.entries(PUBLIC_INQUIRY_STATUS_LABELS).map(([value, label]) => ({
                      value,
                      label,
                    }))}
                  />
                  <Select
                    id={`inq-cust-${inq.id}`}
                    name="matchCustomerId"
                    label="Müşteriyle Eşleştir (Opsiyonel)"
                    defaultValue={inq.matchedCustomerId ?? ""}
                    options={[
                      { value: "", label: "Eşleştirilmemiş" },
                      ...verifiedCustomers.map((c) => ({
                        value: c.customerId!,
                        label: `${c.customerCode} — ${c.email}`,
                      })),
                    ]}
                  />
                  <Textarea
                    id={`inq-rep-${inq.id}`}
                    name="staffReply"
                    label="Ziyaretçiye Açık Yanıt"
                    rows={2}
                    defaultValue={inq.staffReply ?? ""}
                  />
                  <Textarea
                    id={`inq-int-${inq.id}`}
                    name="internalNote"
                    label="Dahili Not (Ziyaretçiye Gösterilmez)"
                    rows={2}
                    defaultValue={inq.internalNote ?? ""}
                  />
                  <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3">
                    <Checkbox
                      id={`inq-conv-${inq.id}`}
                      name="convertToCustomerTicket"
                      label="Eşleştirilen müşteri hesabına bağlı destek talebine (support_tickets) dönüştür"
                      disabled={Boolean(inq.linkedTicketId)}
                    />
                    <Button type="submit" size="sm">
                      Kaydet
                    </Button>
                  </div>
                </Form>
              </div>
            ))
          )}
        </CardBody>
      </Card>
    </div>
  );
}
