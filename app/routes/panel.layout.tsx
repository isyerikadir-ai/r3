import { Form, Outlet, useLoaderData, useLocation, type LoaderFunctionArgs } from "react-router";
import { LogOut } from "lucide-react";
import { CUSTOMER_MENU_ITEMS, DashboardLayout } from "~/components/layout";
import { Button } from "~/components/ui";
import { requireCustomerContext, type AuthenticatedContext } from "~/server/auth/session";

export async function loader({ request }: LoaderFunctionArgs) {
  const authContext = await requireCustomerContext(request);
  return { authContext };
}

export default function PanelLayout() {
  const { authContext } = useLoaderData<{ authContext: AuthenticatedContext }>();
  const { pathname } = useLocation();
  const activeItem = CUSTOMER_MENU_ITEMS.find((item) => item.to === pathname);
  const customerCode = authContext.customer?.customerCode ?? "Atanıyor";

  return (
    <DashboardLayout
      mode="customer"
      pageTitle={activeItem?.label ?? "Müşteri Paneli"}
      sidebarSubtitle={`Müşteri No: ${customerCode}`}
      items={CUSTOMER_MENU_ITEMS}
      showAdminSwitch={authContext.user.role === "admin"}
      headerBadge={`${customerCode} · ${authContext.user.name}`}
      headerActions={
        <Form method="post" action="/panel/guvenlik">
          <input type="hidden" name="intent" value="signout" />
          <Button type="submit" variant="ghost" size="sm" icon={<LogOut className="w-3.5 h-3.5" />}>
            Çıkış Yap
          </Button>
        </Form>
      }
    >
      <Outlet context={authContext} />
    </DashboardLayout>
  );
}
