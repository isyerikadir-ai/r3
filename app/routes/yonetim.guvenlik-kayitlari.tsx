import { Form, useLoaderData, useNavigation, type LoaderFunctionArgs } from "react-router";
import { Alert, Badge, Button, Card, CardBody, CardHeader, EmptyState, LoadingState, Select, Table } from "~/components/ui";
import { formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { hasPermission } from "~/server/auth/rbac";
import { requireManagementContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { listAuditLogs } from "~/server/repositories/dashboardRepository";

export function meta() {
  return buildPageMeta({
    title: "Yönetim · Güvenlik ve İşlem Kayıtları",
    description: "Değiştirilemez sistem güvenlik ve yönetici işlem kayıtları (Audit Logs).",
    path: "/yonetim/guvenlik-kayitlari",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  const actor = await requireManagementContext(request);
  const canFullAudit = hasPermission(actor.user.role, "view_audit_logs");
  const canLimitedAudit = hasPermission(actor.user.role, "view_audit_logs_limited");
  if (!canFullAudit && !canLimitedAudit) {
    throw new Response("İşlem kayıtlarını görüntüleme yetkiniz yok.", { status: 403 });
  }

  const url = new URL(request.url);
  const actionFilter = url.searchParams.get("action") ?? "";

  const { db } = getLocalDatabase();
  const logs = await listAuditLogs(db, {
    actionFilter: actionFilter || undefined,
    limit: 100,
    limitedSupportView: !canFullAudit,
  });

  return {
    logs,
    limitedView: !canFullAudit,
    actionFilter,
  };
}

export default function YonetimAuditLogsPage() {
  const { logs, limitedView, actionFilter } = useLoaderData<typeof loader>();
  const navigation = useNavigation();
  const isLoading = navigation.state === "loading";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--color-text)]">Güvenlik ve İşlem Kayıtları</h2>
          <p className="text-sm text-[var(--color-text-muted)]">
            Kritik hesap, rol, paket fiyat, proje durumu ve sistem ayarı değişikliklerinin kronolojik günlüğü.
          </p>
        </div>
        <Badge variant={limitedView ? "warning" : "brand"}>
          {limitedView ? "Sınırlı Support Görünümü" : "Tam Audit Görünümü"}
        </Badge>
      </div>

      <Alert variant="info" title="Değiştirilemez Kayıt Politikası">
        Audit kayıtları yalnızca eklenir; bu ekranda düzenleme veya silme işlemi bulunmaz. Parola, token
        ve gizli anahtarlar kayıt altına alınmaz.
      </Alert>

      <Card>
        <CardBody>
          <Form method="get" className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            <Select
              id="action"
              name="action"
              label="İşlem Türü Filtresi"
              defaultValue={actionFilter}
              options={[
                { value: "", label: "Tüm İşlemler" },
                { value: "USER_LOGIN_SUCCESS", label: "Başarılı Giriş" },
                { value: "USER_LOGIN_FAILED", label: "Başarısız Giriş" },
                { value: "EMAIL_VERIFIED", label: "E-posta Doğrulama" },
                { value: "CUSTOMER_ACCOUNT_SUSPENDED", label: "Hesap Askıya Alma" },
                { value: "CUSTOMER_ACCOUNT_REACTIVATED", label: "Hesap Etkinleştirme" },
                { value: "CUSTOMER_ACCOUNT_SOFT_DELETED", label: "Hesap Kapatma (Soft-Delete)" },
                { value: "USER_ROLE_CHANGED", label: "Rol Değiştirme" },
                { value: "ADMIN_REVOKED_USER_SESSIONS", label: "Oturum İptali" },
                { value: "SERVICE_PRODUCT_CREATED", label: "Paket Oluşturma" },
                { value: "PACKAGE_PRICE_UPDATED", label: "Paket Fiyat Güncelleme" },
                { value: "SERVICE_PRODUCT_UPDATED", label: "Paket Güncelleme" },
                { value: "PROJECT_CREATED", label: "Proje Oluşturma" },
                { value: "PROJECT_STATUS_CHANGED", label: "Proje Durum Değişikliği" },
                { value: "SYSTEM_SETTINGS_UPDATED", label: "Sistem Ayarı Güncelleme" },
              ]}
            />
            <div className="flex gap-2">
              <Button type="submit" variant="primary">
                Filtrele
              </Button>
              {actionFilter && (
                <a
                  href="/yonetim/guvenlik-kayitlari"
                  className="inline-flex items-center px-3 py-2 rounded-lg border border-[var(--color-border)] text-sm text-[var(--color-text)] hover:border-[var(--color-primary)]"
                >
                  Temizle
                </a>
              )}
            </div>
          </Form>
        </CardBody>
      </Card>

      {isLoading ? (
        <LoadingState label="İşlem kayıtları yükleniyor..." />
      ) : (
        <Card>
          <CardHeader title={`Kayıtlar (${logs.length})`} />
          <CardBody>
            {logs.length === 0 ? (
              <EmptyState
                title="İşlem kaydı bulunamadı"
                description="Seçilen filtreye uygun güvenlik veya yönetici işlem kaydı yok."
              />
            ) : (
              <Table
                rowKey={(r) => r.id}
                data={logs}
                columns={[
                  {
                    key: "time",
                    header: "Tarih (TSİ)",
                    render: (r) => (
                      <span className="text-xs whitespace-nowrap">
                        {formatDateTimeIstanbul(new Date(r.createdAt).toISOString())}
                      </span>
                    ),
                  },
                  {
                    key: "action",
                    header: "İşlem Türü",
                    render: (r) => <span className="font-mono text-xs text-[var(--color-primary)]">{r.action}</span>,
                  },
                  {
                    key: "actor",
                    header: "Kullanıcı / Rol",
                    render: (r) => (
                      <div className="text-xs">
                        <div>{r.actorUserId ?? "system"}</div>
                        <div className="text-[var(--color-text-muted)]">{r.actorRole ?? "-"}</div>
                      </div>
                    ),
                  },
                  {
                    key: "target",
                    header: "İlgili Kayıt",
                    render: (r) => (
                      <span className="font-mono text-xs">
                        {r.targetType}:{r.targetId}
                      </span>
                    ),
                  },
                  {
                    key: "outcome",
                    header: "Sonuç",
                    render: (r) => (
                      <Badge variant={r.outcome === "failed" || r.outcome === "denied" ? "danger" : "success"}>
                        {r.outcome}
                      </Badge>
                    ),
                  },
                  {
                    key: "details",
                    header: "Açıklama / Detay",
                    render: (r) => (
                      <span className="text-xs text-[var(--color-text-muted)] break-all">
                        {limitedView ? "[Support rolünde gizlendi]" : r.detailsJson ?? "-"}
                      </span>
                    ),
                  },
                ]}
              />
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
