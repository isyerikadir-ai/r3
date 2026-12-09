import {
  Form,
  Link,
  redirect,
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
  Input,
  Select,
  Table,
  Textarea,
} from "~/components/ui";
import {
  TICKET_CATEGORY_LABELS,
  TICKET_PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
} from "~/lib/domainLabels";
import { formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requirePermission } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import type { TicketStatus } from "~/server/db/schema";
import { listPrivateFilesForTicket } from "~/server/repositories/fileRepository";
import { startSupportSessionByStaff } from "~/server/repositories/supportMinutesRepository";
import {
  addStaffTicketMessage,
  getTicketDetailForStaff,
  listSupportStaffMembers,
  updateTicketByStaff,
} from "~/server/repositories/supportRepository";
import { assertSameOrigin } from "~/server/services/security";

export function meta({ params }: { params: { ticketId?: string } }) {
  return buildPageMeta({
    title: "Yönetim · Destek Talebi Detayı",
    description: "Talep durum güncelleme, personel atama, dahili not ve destek oturumu.",
    path: `/yonetim/destek-talepleri/${params.ticketId ?? ""}`,
    noIndex: true,
  });
}

export async function loader({ request, params }: LoaderFunctionArgs) {
  await requirePermission(request, "manage_tickets");
  const ticketId = params.ticketId;
  if (!ticketId) throw new Response("Talep bulunamadı.", { status: 404 });

  const { db } = getLocalDatabase();
  const [detail, staffMembers, attachments] = await Promise.all([
    getTicketDetailForStaff(db, ticketId),
    listSupportStaffMembers(db),
    listPrivateFilesForTicket(db, ticketId),
  ]);
  if (!detail) throw new Response("Destek talebi bulunamadı.", { status: 404 });

  return { detail, staffMembers, attachments };
}

export async function action({ request, params }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) {
    return { error: "Origin doğrulaması başarısız." };
  }
  const actor = await requirePermission(request, "manage_tickets");
  const ticketId = params.ticketId;
  if (!ticketId) return { error: "Geçersiz talep." };

  const formData = await request.formData();
  const intent = String(formData.get("intent") || "");
  const { db } = getLocalDatabase();

  try {
    if (intent === "update-meta") {
      const status = String(formData.get("status") || "") as TicketStatus;
      const priority = String(formData.get("priority") || "normal") as
        | "low"
        | "normal"
        | "high"
        | "urgent";
      const assignedToUserId = String(formData.get("assignedToUserId") || "").trim() || null;
      const operatorNotes = String(formData.get("operatorNotes") || "");

      await updateTicketByStaff(db, {
        ticketId,
        status,
        priority,
        assignedToUserId,
        operatorNotes,
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        request,
      });
      return { ok: "Talep bilgileri ve atama güncellendi (audit loga yazıldı)." };
    }

    if (intent === "reply-public" || intent === "reply-internal") {
      const body = String(formData.get("body") || "");
      const isInternalNote = intent === "reply-internal";
      await addStaffTicketMessage(db, {
        ticketId,
        body,
        isInternalNote,
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        request,
      });
      return {
        ok: isInternalNote
          ? "Dahili operatör notu kaydedildi (müşteriye gösterilmez)."
          : "Yanıtınız müşteriye gönderildi.",
      };
    }

    if (intent === "start-session") {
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
      return redirect("/yonetim/destek-dakikalari");
    }

    return { error: "Geçersiz işlem." };
  } catch (err) {
    if (err instanceof Response) throw err;
    return { error: err instanceof Error ? err.message : "İşlem başarısız." };
  }
}

export default function YonetimDestekDetayPage() {
  const { detail, staffMembers, attachments } = useLoaderData<typeof loader>();
  const actionData = useActionData<{ ok?: string; error?: string }>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  const { ticket, customer, messages, history } = detail;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/yonetim/destek-talepleri" className="text-xs text-[var(--color-primary)] hover:underline">
            ← Destek Taleplerine Dön
          </Link>
          <h2 className="text-xl font-bold mt-1 flex flex-wrap items-center gap-2">
            <span className="font-mono text-[var(--color-primary)]">{ticket.ticketCode}</span>
            <span>{ticket.subject}</span>
          </h2>
          <p className="text-xs text-[var(--color-text-muted)]">
            Müşteri: <span className="font-mono text-[var(--color-primary)]">{customer.customerCode}</span>{" "}
            — {customer.name} ({customer.email}) · Kategori:{" "}
            {TICKET_CATEGORY_LABELS[ticket.category] ?? ticket.category}
          </p>
        </div>
        <Badge variant="brand">{TICKET_STATUS_LABELS[ticket.status] ?? ticket.status}</Badge>
      </div>

      {actionData?.ok && (
        <Alert variant="success" title="Tamamlandı">
          {actionData.ok}
        </Alert>
      )}
      {actionData?.error && (
        <Alert variant="danger" title="Hata">
          {actionData.error}
        </Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Mesajlar + Yanıt/Dahili Not */}
        <div className="lg:col-span-7 space-y-6">
          <Card>
            <CardHeader title={`Mesajlar ve Dahili Notlar (${messages.length})`} />
            <CardBody className="space-y-3">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`p-4 rounded-lg border ${
                    m.isInternalNote
                      ? "border-[#EF4444] bg-[#221111]"
                      : m.senderRole === "customer"
                        ? "border-[var(--color-border)] bg-[var(--color-surface-elevated)]"
                        : "border-[var(--color-primary)] bg-[#1B1700]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">
                        {m.senderRole === "customer" ? customer.name : `Personel (${m.senderRole})`}
                      </span>
                      {m.isInternalNote && (
                        <Badge variant="danger">Dahili Not (Müşteriye Gizli)</Badge>
                      )}
                    </div>
                    <span className="text-[var(--color-text-muted)]">
                      {formatDateTimeIstanbul(new Date(m.createdAt).toISOString())}
                    </span>
                  </div>
                  <p className="text-sm whitespace-pre-wrap">{m.body}</p>
                </div>
              ))}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Müşteriye Yanıt Ver" />
            <CardBody>
              <Form method="post" className="space-y-3">
                <input type="hidden" name="intent" value="reply-public" />
                <Textarea
                  id="st-reply"
                  name="body"
                  label="Müşteri Tarafında Görünecek Yanıt"
                  required
                  rows={4}
                />
                <Button type="submit" loading={isSubmitting}>
                  Müşteriye Yanıt Gönder
                </Button>
              </Form>
            </CardBody>
          </Card>

          <Card className="border-[#EF4444]">
            <CardHeader
              title="Dahili Not Ekle (Müşteriye Gösterilmez)"
              description="Yalnızca Admin ve Support personeli görebilir; müşteri panelinde asla görünmez."
            />
            <CardBody>
              <Form method="post" className="space-y-3">
                <input type="hidden" name="intent" value="reply-internal" />
                <Textarea
                  id="st-int"
                  name="body"
                  label="Dahili Operatör Notu"
                  required
                  rows={3}
                  placeholder="Teknik inceleme, AnyDesk bağlantı notu veya iç takip bilgisi..."
                />
                <Button type="submit" variant="danger" loading={isSubmitting}>
                  Dahili Notu Kaydet
                </Button>
              </Form>
            </CardBody>
          </Card>
        </div>

        {/* Sağ Yönetim Kutuları */}
        <div className="lg:col-span-5 space-y-6">
          <Card>
            <CardHeader title="Durum, Öncelik ve Personel Ataması" />
            <CardBody>
              <Form method="post" className="space-y-3">
                <input type="hidden" name="intent" value="update-meta" />
                <Select
                  id="meta-st"
                  name="status"
                  label="Talep Durumu"
                  defaultValue={ticket.status}
                  options={[
                    { value: "open", label: TICKET_STATUS_LABELS.open },
                    { value: "in_progress", label: TICKET_STATUS_LABELS.in_progress },
                    { value: "waiting_customer", label: TICKET_STATUS_LABELS.waiting_customer },
                    { value: "waiting_support", label: TICKET_STATUS_LABELS.waiting_support },
                    { value: "resolved", label: TICKET_STATUS_LABELS.resolved },
                    { value: "closed", label: TICKET_STATUS_LABELS.closed },
                  ]}
                />
                <Select
                  id="meta-pri"
                  name="priority"
                  label="Öncelik"
                  defaultValue={ticket.priority}
                  options={Object.entries(TICKET_PRIORITY_LABELS).map(([value, label]) => ({
                    value,
                    label,
                  }))}
                />
                <Select
                  id="meta-assign"
                  name="assignedToUserId"
                  label="Atanan Destek Personeli"
                  defaultValue={ticket.assignedToUserId ?? ""}
                  options={[
                    { value: "", label: "Atanmamış" },
                    ...staffMembers.map((s) => ({
                      value: s.id,
                      label: `${s.name} (${s.role})`,
                    })),
                  ]}
                />
                <Textarea
                  id="meta-op"
                  name="operatorNotes"
                  label="Operatör Özet Notu"
                  rows={2}
                  defaultValue={ticket.operatorNotes ?? ""}
                />
                <Button type="submit" loading={isSubmitting}>
                  Bilgileri Güncelle
                </Button>
              </Form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Teknik Destek Oturumu Başlat"
              description="Fiili teknik çalışma başladığında sunucu zamanlı oturum sayacını başlatır."
            />
            <CardBody>
              <Form method="post" className="space-y-3">
                <input type="hidden" name="intent" value="start-session" />
                <Select
                  id="ses-ch"
                  name="channel"
                  label="Bağlantı Kanalı"
                  options={[
                    { value: "anydesk", label: "AnyDesk" },
                    { value: "whatsapp", label: "WhatsApp (Manuel)" },
                    { value: "other", label: "Diğer Teknik Çalışma" },
                  ]}
                />
                <Input
                  id="ses-sum"
                  name="problemSummary"
                  label="Çalışma Konusu"
                  defaultValue={ticket.subject}
                />
                <Button type="submit" variant="outline" loading={isSubmitting}>
                  Destek Oturumu Başlat
                </Button>
              </Form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title={`Dosya Ekleri (R2 · ${attachments.length})`} />
            <CardBody className="space-y-3">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-3 py-2 text-xs"
                >
                  <span className="truncate font-medium text-[var(--color-text)]">
                    {att.originalFileName} ({(att.sizeBytes / 1024).toFixed(1)} KB)
                  </span>
                  <a
                    href={`/api/files/${att.id}`}
                    className="text-[var(--color-primary)] hover:underline"
                  >
                    Güvenli İndir
                  </a>
                </div>
              ))}
              <Form
                method="post"
                action="/api/files/upload"
                encType="multipart/form-data"
                className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--color-border)]"
              >
                <input type="hidden" name="scope" value="ticket_attachment" />
                <input type="hidden" name="ticketId" value={ticket.id} />
                <input type="hidden" name="returnTo" value={`/yonetim/destek-talepleri/${ticket.id}`} />
                <input
                  aria-label="Destek dosyası seçin"
                  name="file"
                  type="file"
                  required
                  className="text-xs text-[var(--color-text-muted)]"
                />
                <Button type="submit" size="sm" variant="outline">
                  Ek Yükle
                </Button>
              </Form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title={`İşlem Geçmişi (${history.length})`} />
            <CardBody>
              <Table
                rowKey={(r) => r.id}
                data={history}
                columns={[
                  { key: "act", header: "Aksiyon", render: (r) => <span className="font-mono text-xs">{r.action}</span> },
                  {
                    key: "dt",
                    header: "Tarih",
                    render: (r) => (
                      <span className="text-xs whitespace-nowrap">
                        {formatDateTimeIstanbul(new Date(r.createdAt).toISOString())}
                      </span>
                    ),
                  },
                ]}
              />
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
