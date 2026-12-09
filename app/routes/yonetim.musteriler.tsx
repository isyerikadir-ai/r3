import { Form, Link, useLoaderData, useSearchParams, type LoaderFunctionArgs } from "react-router";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Input, Pagination, Select, Table } from "~/components/ui";
import { formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requirePermission } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import type { AccountStatus } from "~/server/db/schema";
import { listCustomers } from "~/server/repositories/customerRepository";

export function meta() {
  return buildPageMeta({
    title: "Yönetim · Müşteriler",
    description: "Müşteri listesi, arama, filtreleme ve sayfalama.",
    path: "/yonetim/musteriler",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  await requirePermission(request, "view_customers");
  const url = new URL(request.url);
  const search = url.searchParams.get("q") ?? "";
  const status = (url.searchParams.get("status") ?? "all") as "all" | AccountStatus;
  const emailVerified = (url.searchParams.get("emailVerified") ?? "all") as
    | "all"
    | "verified"
    | "unverified";
  const sortOrder = (url.searchParams.get("sort") ?? "desc") as "desc" | "asc";
  const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);

  const { db } = getLocalDatabase();
  const data = await listCustomers(db, {
    search,
    status,
    emailVerified,
    sortOrder,
    page,
    pageSize: 15,
  });

  return { data, filters: { search, status, emailVerified, sortOrder } };
}

export default function YonetimMusterilerPage() {
  const { data, filters } = useLoaderData<typeof loader>();
  const [searchParams, setSearchParams] = useSearchParams();

  const onPageChange = (nextPage: number) => {
    const next = new URLSearchParams(searchParams);
    next.set("page", String(nextPage));
    setSearchParams(next);
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Müşteri Arama ve Filtreleme" />
        <CardBody>
          <Form method="get" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <Input
              id="f-q"
              name="q"
              label="Arama (Ad, E-posta, M-No)"
              defaultValue={filters.search}
              placeholder="M-100001 veya ad/e-posta"
            />
            <Select
              id="f-status"
              name="status"
              label="Hesap Durumu"
              defaultValue={filters.status}
              options={[
                { value: "all", label: "Tümü" },
                { value: "active", label: "Aktif (active)" },
                { value: "pending_email", label: "Doğrulama Bekliyor" },
                { value: "suspended", label: "Askıya Alındı" },
                { value: "deleted", label: "Kapatıldı (deleted)" },
              ]}
            />
            <Select
              id="f-email"
              name="emailVerified"
              label="E-posta Doğrulama"
              defaultValue={filters.emailVerified}
              options={[
                { value: "all", label: "Tümü" },
                { value: "verified", label: "Doğrulanmış" },
                { value: "unverified", label: "Doğrulanmamış" },
              ]}
            />
            <Select
              id="f-sort"
              name="sort"
              label="Kayıt Tarihi Sırası"
              defaultValue={filters.sortOrder}
              options={[
                { value: "desc", label: "Yeniden Eskiye" },
                { value: "asc", label: "Eskiden Yeniye" },
              ]}
            />
            <div className="flex gap-2">
              <Button type="submit" className="flex-1">
                Filtrele
              </Button>
              <Link
                to="/yonetim/musteriler"
                className="inline-flex items-center justify-center px-3 h-10 rounded-lg border border-[var(--color-border)] text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
              >
                Sıfırla
              </Link>
            </div>
          </Form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title={`Müşteri ve Hesap Listesi (${data.total} kayıt)`}
          description="Satıra veya Detay bağlantısına tıklayarak hesap yönetimi işlemlerini yapabilirsiniz."
        />
        <CardBody>
          <Table
            rowKey={(r) => r.userId}
            data={data.rows}
            emptyFallback={
              <EmptyState
                title="Eşleşen müşteri bulunamadı"
                description="Arama kriterlerinizi değiştirerek tekrar deneyebilirsiniz."
              />
            }
            columns={[
              {
                key: "code",
                header: "Müşteri No",
                render: (r) => (
                  <span className="font-mono text-[var(--color-primary)] whitespace-nowrap">
                    {r.customerCode ?? "—"}
                  </span>
                ),
              },
              { key: "username", header: "Kullanıcı", render: (r) => r.name },
              { key: "first", header: "Ad", render: (r) => r.firstName },
              { key: "last", header: "Soyad", render: (r) => r.lastName },
              { key: "email", header: "E-posta", render: (r) => r.email },
              {
                key: "ev",
                header: "E-posta Doğrulama",
                render: (r) => (
                  <Badge variant={r.emailVerified ? "success" : "warning"}>
                    {r.emailVerified ? "Doğrulandı" : "Bekliyor"}
                  </Badge>
                ),
              },
              {
                key: "status",
                header: "Hesap Durumu",
                render: (r) => (
                  <Badge
                    variant={
                      r.accountStatus === "active"
                        ? "success"
                        : r.accountStatus === "suspended" || r.accountStatus === "deleted"
                          ? "danger"
                          : "warning"
                    }
                  >
                    {r.accountStatus}
                  </Badge>
                ),
              },
              { key: "role", header: "Rol", render: (r) => <Badge variant="neutral">{r.role}</Badge> },
              {
                key: "reg",
                header: "Kayıt (TSİ)",
                render: (r) => formatDateTimeIstanbul(new Date(r.createdAt).toISOString()),
              },
              {
                key: "lastLogin",
                header: "Son Giriş",
                render: (r) =>
                  r.lastLoginAt ? formatDateTimeIstanbul(new Date(r.lastLoginAt).toISOString()) : "—",
              },
              {
                key: "act",
                header: "İşlem",
                render: (r) => (
                  <Link
                    to={`/yonetim/musteriler/${r.userId}`}
                    className="text-xs font-semibold text-[var(--color-primary)] hover:underline whitespace-nowrap"
                  >
                    Detay →
                  </Link>
                ),
              },
            ]}
          />
          <Pagination page={data.page} totalPages={data.totalPages} onPageChange={onPageChange} />
        </CardBody>
      </Card>
    </div>
  );
}
