import { eq } from "drizzle-orm";
import { redirect } from "react-router";
import { getLocalDatabase } from "~/server/db/client";
import { customers, users } from "~/server/db/schema";
import { getAuth } from "~/server/auth/auth";
import {
  canAccessManagementShell,
  hasPermission,
  type AppPermission,
} from "~/server/auth/rbac";

export interface AuthenticatedContext {
  user: {
    id: string;
    email: string;
    name: string;
    firstName: string;
    lastName: string;
    emailVerified: boolean;
    role: "customer" | "support" | "admin";
    accountStatus: "pending_email" | "active" | "suspended" | "deleted";
    mfaEnabled: boolean;
    createdAt: Date;
    lastLoginAt: Date | null;
  };
  customer: {
    id: string;
    customerCode: string;
    phone: string | null;
    companyName: string | null;
  } | null;
  session: {
    id: string;
    token: string;
    expiresAt: Date;
  };
}

export async function getAuthenticatedContext(
  request: Request,
): Promise<AuthenticatedContext | null> {
  const auth = getAuth(request);
  const res = await auth.api.getSession({ headers: request.headers });
  if (!res?.session || !res?.user) {
    return null;
  }

  const { db } = getLocalDatabase();
  const [userRow] = await db
    .select()
    .from(users)
    .where(eq(users.id, res.user.id))
    .limit(1);

  if (!userRow || !userRow.emailVerified || userRow.accountStatus !== "active") {
    return null;
  }

  const [customerRow] = await db
    .select()
    .from(customers)
    .where(eq(customers.userId, userRow.id))
    .limit(1);

  return {
    user: {
      id: userRow.id,
      email: userRow.email,
      name: userRow.name,
      firstName: userRow.firstName,
      lastName: userRow.lastName,
      emailVerified: userRow.emailVerified,
      role: userRow.role,
      accountStatus: userRow.accountStatus,
      mfaEnabled: userRow.mfaEnabled,
      createdAt: userRow.createdAt,
      lastLoginAt: userRow.lastLoginAt ?? null,
    },
    customer: customerRow
      ? {
          id: customerRow.id,
          customerCode: customerRow.customerCode,
          phone: customerRow.phone,
          companyName: customerRow.companyName,
        }
      : null,
    session: {
      id: res.session.id,
      token: res.session.token,
      expiresAt: res.session.expiresAt,
    },
  };
}

export async function requireCustomerContext(request: Request): Promise<AuthenticatedContext> {
  const ctx = await getAuthenticatedContext(request);
  if (!ctx) {
    const url = new URL(request.url);
    throw redirect(`/giris?redirectTo=${encodeURIComponent(url.pathname + url.search)}`);
  }
  return ctx;
}

/**
 * Yönetim paneli kabuğuna yalnızca `admin` veya `support` rolleri girebilir.
 */
export async function requireManagementContext(request: Request): Promise<AuthenticatedContext> {
  const ctx = await getAuthenticatedContext(request);
  if (!ctx) {
    const url = new URL(request.url);
    throw redirect(`/giris?redirectTo=${encodeURIComponent(url.pathname + url.search)}`);
  }
  if (!canAccessManagementShell(ctx.user.role)) {
    throw new Response("Bu alana erişim yetkiniz bulunmamaktadır.", { status: 403 });
  }
  return ctx;
}

/**
 * Her yönetici/destek işleminde zorunlu izin kontrolü.
 */
export async function requirePermission(
  request: Request,
  permission: AppPermission,
  grantedExtras?: ReadonlySet<AppPermission>,
): Promise<AuthenticatedContext> {
  const ctx = await requireManagementContext(request);
  if (!hasPermission(ctx.user.role, permission, grantedExtras)) {
    throw new Response("Bu işlem için yetkiniz bulunmamaktadır.", { status: 403 });
  }
  return ctx;
}

export async function requireAdminContext(request: Request): Promise<AuthenticatedContext> {
  const ctx = await requireManagementContext(request);
  if (ctx.user.role !== "admin") {
    throw new Response("Bu alan yalnızca yönetici (admin) rolüne açıktır.", { status: 403 });
  }
  return ctx;
}
