import { redirect, type ActionFunctionArgs } from "react-router";
import { getAuthenticatedContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import type { PrivateFileScope } from "~/server/db/schema";
import { uploadPrivateFile } from "~/server/repositories/fileRepository";
import { assertSameOrigin } from "~/server/services/security";
import { getPrivateStorage } from "~/server/services/securityPorts";

function sanitizeReturnTo(raw: string | null): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return null;
  return raw;
}

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== "POST") {
    return Response.json({ ok: false, error: "Method Not Allowed" }, { status: 405 });
  }
  if (!assertSameOrigin(request)) {
    return Response.json({ ok: false, error: "Origin doğrulaması başarısız." }, { status: 403 });
  }

  const ctx = await getAuthenticatedContext(request);
  if (!ctx) {
    return Response.json({ ok: false, error: "Kimlik doğrulaması gereklidir." }, { status: 401 });
  }

  const formData = await request.formData();
  const uploaded = formData.get("file");
  const returnTo = sanitizeReturnTo(formData.get("returnTo")?.toString() ?? null);
  const scopeRaw = String(formData.get("scope") || "ticket_attachment") as PrivateFileScope;
  const ticketId = formData.get("ticketId")?.toString() || null;
  const projectId = formData.get("projectId")?.toString() || null;
  const ownerCustomerId = formData.get("ownerCustomerId")?.toString() || ctx.customer?.id || null;

  if (!["project_delivery", "ticket_attachment", "admin_internal"].includes(scopeRaw)) {
    return Response.json({ ok: false, error: "Geçersiz dosya kapsamı." }, { status: 400 });
  }

  if (!(uploaded instanceof File) || uploaded.size === 0) {
    if (returnTo) {
      return redirect(`${returnTo}?fileError=${encodeURIComponent("Lütfen geçerli bir dosya seçin.")}`);
    }
    return Response.json({ ok: false, error: "Dosya seçilmedi veya dosya boş." }, { status: 400 });
  }

  const bytes = new Uint8Array(await uploaded.arrayBuffer());
  const { db } = getLocalDatabase();
  const storage = getPrivateStorage();

  try {
    const result = await uploadPrivateFile(db, storage, {
      fileName: uploaded.name,
      declaredMime: uploaded.type,
      bytes,
      scope: scopeRaw,
      ticketId,
      projectId,
      ownerCustomerId,
      actorUserId: ctx.user.id,
      actorRole: ctx.user.role,
      actorCustomerId: ctx.customer?.id ?? null,
      request,
    });

    if (returnTo) {
      return redirect(`${returnTo}?fileOk=${encodeURIComponent(result.originalFileName)}`);
    }
    return Response.json({ ok: true, file: result }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Dosya yüklenemedi.";
    if (returnTo) {
      return redirect(`${returnTo}?fileError=${encodeURIComponent(message)}`);
    }
    return Response.json({ ok: false, error: message }, { status: 400 });
  }
}
