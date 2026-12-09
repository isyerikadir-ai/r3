import { Form, Outlet, useLoaderData, useLocation, type LoaderFunctionArgs } from "react-router";
import { LogOut } from "lucide-react";
import { ADMIN_MENU_ITEMS, DashboardLayout } from "~/components/layout";
import { Button } from "~/components/ui";
import { requireManagementContext, type AuthenticatedContext } from "~/server/auth/session";

export async function loader({ request }: LoaderFunctionArgs) {
  const adminContext = await requireManagementContext(request);
  return { adminContext };
}

export default function YonetimLayout() {
  const { adminContext } = useLoaderData<{ adminContext: AuthenticatedContext }>();
  const { pathname } = useLocation();
  const activeItem = ADMIN_MENU_ITEMS.find((item) => item.to === pathname);

  return (
    <DashboardLayout
      mode="admin"
      pageTitle={`Yönetim · ${activeItem?.label ?? "Detay"}`}
      sidebarSubtitle={`${adminContext.user.role.toUpperCase()} · ${adminContext.user.email}`}
      items={ADMIN_MENU_ITEMS}
      headerBadge={`${adminContext.user.role.toUpperCase()} · ${adminContext.user.name}`}
      headerActions={
        <Form method="post" action="/panel/guvenlik">
          <input type="hidden" name="intent" value="signout" />
          <Button type="submit" variant="ghost" size="sm" icon={<LogOut className="w-3.5 h-3.5" />}>
            Çıkış Yap
          </Button>
        </Form>
      }
    >
      <Outlet context={adminContext} />
    </DashboardLayout>
  );
}
