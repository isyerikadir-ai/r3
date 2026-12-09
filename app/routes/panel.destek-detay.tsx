import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  useSearchParams,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "react-router";
import { Paperclip, ShieldCheck } from "lucide-react";
import { Alert, Badge, Button, Card, CardBody, CardHeader, Textarea } from "~/components/ui";
import {
  TICKET_CATEGORY_LABELS,
  TICKET_PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
} from "~/lib/domainLabels";
import { formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requireCustomerContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { listPrivateFilesForTicket } from "~/server/repositories/fileRepository";
import {
  addCustomerTicketReply,
  getCustomerTicketDetail,
} from "~/server/repositories/supportRepository";
import { assertSameOrigin } from "~/server/services/security";

export function meta({ params }: { params: { ticketId?: string } }) {
  return buildPageMeta({
    title: "Müşteri Paneli · Destek Talebi Detayı",
    description: "POK destek talebi mesajları ve durum takibi.",
    path: `/panel/destek/${params.ticketId ?? ""}`,
    noIndex: true,
  });
}

export async function loader({ request, params }: LoaderFunctionArgs) {
  const ctx = await requireCustomerContext(request);
  const ticketId = params.ticketId;
  if (!ticketId) throw new Response("Talep bulunamadı.", { status: 404 });

  const { db } = getLocalDatabase();
  const detail = await getCustomerTicketDetail(db, ticketId, ctx.customer!.id);
  if (!detail) {
    throw new Response("Destek talebi bulunamadı veya erişim yetkiniz yok.", { status: 404 });
  }
  const attachments = await listPrivateFilesForTicket(db, ticketId);
  return { detail, attachments };
}

export async function action({ request, params }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) {
    return { error: "Güvenlik doğrulaması başarısız (Origin hatası)." };
  }
  const ctx = await requireCustomerContext(request);
  const ticketId = params.ticketId;
  if (!ticketId) return { error: "Geçersiz talep." };

  const formData = await request.formData();
  const body = String(formData.get("body") || "");
  const { db } = getLocalDatabase();

  try {
    await addCustomerTicketReply(db, {
      ticketId,
      customerId: ctx.customer!.id,
      userId: ctx.user.id,
      body,
      request,
    });
    return { ok: "Yanıtınız talebe eklendi." };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Mesaj gönderilemedi." };
  }
}

export default function PanelDestekDetayPage() {
  const { detail, attachments } = useLoaderData<typeof loader>();
  const [searchParams] = useSearchParams();
  const fileOk = searchParams.get("fileOk");
  const fileError = searchParams.get("fileError");
  const actionData = useActionData<{ ok?: string; error?: string }>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  const { ticket, messages } = detail;

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/panel/destek" className="text-xs text-[var(--color-primary)] hover:underline">
            ← Destek Taleplerime Dön
          </Link>
          <h2 className="text-xl font-bold mt-1 flex flex-wrap items-center gap-2">
            <span className="font-mono text-[var(--color-primary)]">{ticket.ticketCode}</span>
            <span>{ticket.subject}</span>
          </h2>
        </div>
        <div className="flex gap-2">
          <Badge variant="neutral">{TICKET_PRIORITY_LABELS[ticket.priority] ?? ticket.priority}</Badge>
          <Badge variant={ticket.status === "resolved" || ticket.status === "closed" ? "success" : "brand"}>
            {TICKET_STATUS_LABELS[ticket.status] ?? ticket.status}
          </Badge>
        </div>
      </div>

      {actionData?.ok && (
        <Alert variant="success" title="Mesaj Gönderildi">
          {actionData.ok}
        </Alert>
      )}
      {actionData?.error && (
        <Alert variant="danger" title="Hata">
          {actionData.error}
        </Alert>
      )}

      <Card>
        <CardBody className="flex flex-wrap gap-4 text-xs text-[var(--color-text-muted)]">
          <span>Kategori: {TICKET_CATEGORY_LABELS[ticket.category] ?? ticket.category}</span>
          <span>Kaynak: {ticket.source === "whatsapp_manual" ? "WhatsApp Business (Manuel)" : "Müşteri Paneli"}</span>
          <span>Açılış (TSİ): {formatDateTimeIstanbul(new Date(ticket.createdAt).toISOString())}</span>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={`Görüşme Geçmişi (${messages.length})`} />
        <CardBody className="space-y-3">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`p-4 rounded-lg border ${
                m.senderRole === "customer"
                  ? "border-[var(--color-border)] bg-[var(--color-surface-elevated)]"
                  : "border-[var(--color-primary)] bg-[#1B1700]"
              }`}
            >
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-semibold text-[var(--color-primary)]">
                  {m.senderRole === "customer" ? "Siz" : "POK Destek Ekibi"}
                </span>
                <span className="text-[var(--color-text-muted)]">
                  {formatDateTimeIstanbul(new Date(m.createdAt).toISOString())}
                </span>
              </div>
              <p className="text-sm whitespace-pre-wrap">{m.body}</p>
            </div>
          ))}
        </CardBody>
      </Card>

      {ticket.status !== "closed" ? (
        <Card>
          <CardHeader title="Ek Mesaj / Yanıt Ekle" />
          <CardBody>
            <Form method="post" className="space-y-4">
              <Textarea
                id="reply-body"
                name="body"
                label="Mesajınız"
                required
                rows={4}
                placeholder="Eklemek istediğiniz detayı yazın..."
              />
              <div className="flex flex-wrap gap-3">
                <Button type="submit" loading={isSubmitting}>
                  Yanıtı Gönder
                </Button>
                <Link
                  to="/panel/randevular"
                  className="inline-flex items-center px-4 py-2 rounded-lg border border-[var(--color-border)] text-sm hover:border-[var(--color-primary)]"
                >
                  AnyDesk Randevusu Planla →
                </Link>
              </div>
            </Form>
          </CardBody>
        </Card>
      ) : (
        <Alert variant="info" title="Talep Kapatıldı">
          Bu destek talebi kapatılmıştır. Yeni bir konu için{" "}
          <Link to="/panel/destek/yeni" className="underline text-[var(--color-primary)]">
            yeni destek talebi
          </Link>{" "}
          oluşturabilirsiniz.
        </Alert>
      )}

      <Card>
        <CardHeader
          title={`Özel Dosya Ekleri (${attachments.length})`}
          description="Ekler yalnızca sizin oturumunuza ve yetkili destek ekibine açık private R2 alanında tutulur (.pdf, .png, .jpg, .webp, .txt)."
        />
        <CardBody className="space-y-4">
          {fileOk && (
            <Alert variant="success" title="Dosya Eklendi">
              {fileOk} dosyası talebinize eklendi.
            </Alert>
          )}
          {fileError && (
            <Alert variant="danger" title="Dosya Yüklenemedi">
              {fileError}
            </Alert>
          )}
          {attachments.length > 0 && (
            <div className="space-y-2">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <Paperclip className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                    <span className="font-medium text-[var(--color-text)]">{att.originalFileName}</span>
                    <span className="text-[var(--color-text-muted)]">
                      ({(att.sizeBytes / 1024).toFixed(1)} KB)
                    </span>
                  </div>
                  <a
                    href={`/api/files/${att.id}`}
                    className="inline-flex items-center gap-1 text-[var(--color-primary)] hover:underline"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" /> Güvenli İndir
                  </a>
                </div>
              ))}
            </div>
          )}

          {ticket.status !== "closed" && (
            <Form
              method="post"
              action="/api/files/upload"
              encType="multipart/form-data"
              className="flex flex-wrap items-center gap-3 pt-2 border-t border-[var(--color-border)]"
            >
              <input type="hidden" name="scope" value="ticket_attachment" />
              <input type="hidden" name="ticketId" value={ticket.id} />
              <input type="hidden" name="returnTo" value={`/panel/destek/${ticket.id}`} />
              <input
                aria-label="Destek talebi dosyası seçin"
                name="file"
                type="file"
                required
                className="text-xs text-[var(--color-text-muted)] file:mr-2 file:rounded-lg file:border-0 file:bg-[var(--color-primary)] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-black"
              />
              <Button type="submit" variant="outline" size="sm">
                Dosya Ekle
              </Button>
            </Form>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
