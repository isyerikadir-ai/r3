import { Form, useLoaderData, useSearchParams, type LoaderFunctionArgs } from "react-router";
import { Lock, ShieldCheck, Trash2, Upload } from "lucide-react";
import { Alert, Badge, Button, Card, CardBody, CardHeader, EmptyState, Select } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";
import { requireManagementContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { listCustomers } from "~/server/repositories/customerRepository";
import { getMaxUploadBytesLimit, listPrivateFilesForStaff } from "~/server/repositories/fileRepository";
import { listTicketsForStaff } from "~/server/repositories/supportRepository";

export function meta() {
  return buildPageMeta({
    title: "Yönetim · R2 Dosya Yönetimi",
    description: "POK.COM.TR Cloudflare R2 özel (private) dosya depolama yönetimi.",
    path: "/yonetim/dosyalar",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireManagementContext(request);
  const { db } = getLocalDatabase();
  const [files, customers, tickets] = await Promise.all([
    listPrivateFilesForStaff(db, ctx.user.role),
    listCustomers(db, { pageSize: 100 }),
    listTicketsForStaff(db, {}),
  ]);

  return {
    role: ctx.user.role,
    files,
    customers: customers.rows,
    tickets: tickets.slice(0, 50),
    maxUploadMb: Math.round((getMaxUploadBytesLimit() / (1024 * 1024)) * 10) / 10,
  };
}

export default function YonetimDosyalarPage() {
  const { role, files, customers, tickets, maxUploadMb } = useLoaderData<typeof loader>();
  const [params] = useSearchParams();
  const fileOk = params.get("fileOk");
  const fileError = params.get("fileError");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--color-text)]">
            Özel Dosya Yönetimi (Cloudflare R2)
          </h2>
          <p className="text-sm text-[var(--color-text-muted)]">
            Tüm dosyalar yalnızca private bucket (`pok-staging-private`) üzerinde UUID anahtarıyla tutulur; herkese açık `r2.dev` bağlantısı üretilmez.
          </p>
        </div>
        <Badge variant="brand">
          <Lock className="w-3.5 h-3.5 mr-1 inline" /> Private Bucket
        </Badge>
      </div>

      {fileOk && (
        <Alert variant="success" title="Dosya Yüklendi">
          {fileOk} güvenlik ve imza kontrollerinden geçerek R2 özel alanına kaydedildi.
        </Alert>
      )}
      {fileError && (
        <Alert variant="danger" title="Dosya Yüklenemedi">
          {fileError}
        </Alert>
      )}

      <Alert variant="info" title="Güvenlik ve Allowlist Kuralları">
        İzin verilen türler: `.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.txt` (maksimum {maxUploadMb} MB).
        Magic-byte dosya imzası ve RBAC/IDOR kontrolü sunucu tarafında uygulanır; indirmeler `X-Content-Type-Options: nosniff` başlığıyla yalnızca yetkili oturumlara verilir.
      </Alert>

      <Card>
        <CardHeader
          title="Yeni Dosya Yükle"
          description="Destek eki veya yönetici dahili belgesi olarak R2 özel alanına dosya aktarın."
        />
        <CardBody>
          <Form
            method="post"
            action="/api/files/upload"
            encType="multipart/form-data"
            className="grid gap-4 sm:grid-cols-2"
          >
            <input type="hidden" name="returnTo" value="/yonetim/dosyalar" />
            <Select
              id="r2-scope"
              name="scope"
              label="Dosya Kapsamı"
              defaultValue={role === "admin" ? "admin_internal" : "ticket_attachment"}
              options={[
                ...(role === "admin"
                  ? [{ value: "admin_internal", label: "Yönetici Dahili Belgesi (Sadece Admin)" }]
                  : []),
                { value: "ticket_attachment", label: "Destek Talebi Eki" },
              ]}
            />
            <Select
              id="r2-customer"
              name="ownerCustomerId"
              label="İlişkili Müşteri (Opsiyonel)"
              options={[
                { value: "", label: "Müşteri seçilmedi" },
                ...customers.map((c) => ({
                  value: c.customerId ?? "",
                  label: `${c.customerCode ?? "-"} · ${c.name}`,
                })),
              ]}
            />
            <Select
              id="r2-ticket"
              name="ticketId"
              label="Destek Talebi (Destek Eki ise zorunlu)"
              options={[
                { value: "", label: "Talep seçin" },
                ...tickets.map((t) => ({
                  value: t.id,
                  label: `${t.ticketCode} · ${t.subject}`,
                })),
              ]}
            />
            <div className="space-y-1.5">
              <label htmlFor="r2-file" className="block text-sm font-medium text-[var(--color-text)]">
                Dosya Seç (.pdf, .png, .jpg, .webp, .txt)
              </label>
              <input
                id="r2-file"
                name="file"
                type="file"
                required
                className="block w-full text-sm text-[var(--color-text-muted)] file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--color-primary)] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-black"
              />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit">
                <Upload className="w-4 h-4 mr-1.5" /> R2 Özel Alanına Yükle
              </Button>
            </div>
          </Form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={`Kayıtlı Dosyalar (${files.length})`} />
        <CardBody>
          {files.length === 0 ? (
            <EmptyState
              title="Henüz kayıtlı dosya yok"
              description="Yukarıdaki formdan veya destek taleplerinden yüklenen özel dosyalar burada listelenir."
            />
          ) : (
            <div className="space-y-3">
              {files.map((f) => (
                <div
                  key={f.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-sm text-[var(--color-text)]">
                        {f.originalFileName}
                      </span>
                      <Badge variant="neutral">{f.mimeType}</Badge>
                      <Badge variant={f.scope === "admin_internal" ? "warning" : "brand"}>
                        {f.scope}
                      </Badge>
                    </div>
                    <p className="text-xs text-[var(--color-text-muted)] font-mono">
                      Boyut: {(f.sizeBytes / 1024).toFixed(1)} KB · Anahtar: {f.r2Key}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={`/api/files/${f.id}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-surface)]"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" /> Yetkili İndir
                    </a>
                    <Form method="post" action={`/api/files/${f.id}`}>
                      <input type="hidden" name="returnTo" value="/yonetim/dosyalar" />
                      <Button type="submit" size="sm" variant="ghost">
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </Form>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
