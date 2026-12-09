import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { redirect } from "react-router";
import { getAuthenticatedContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import {
  deletePrivateFileAuthorized,
  downloadPrivateFileAuthorized,
} from "~/server/repositories/fileRepository";
import { assertSameOrigin } from "~/server/services/security";
import { getPrivateStorage } from "~/server/services/securityPorts";

export async function loader({ request, params }: LoaderFunctionArgs) {
  const ctx = await getAuthenticatedContext(request);
  if (!ctx) {
    return Response.json({ ok: false, error: "Kimlik doğrulaması gereklidir." }, { status: 401 });
  }

  const fileId = params.fileId;
  if (!fileId) {
    return Response.json({ ok: false, error: "Dosya kimliği eksik." }, { status: 400 });
  }

  const { db } = getLocalDatabase();
  const storage = getPrivateStorage();
  const res = await downloadPrivateFileAuthorized(db, storage, {
    fileId,
    actorUserId: ctx.user.id,
    actorRole: ctx.user.role,
    actorCustomerId: ctx.customer?.id ?? null,
    request,
  });

  if (!res.ok) {
    return Response.json({ ok: false, error: res.message }, { status: res.status });
  }

  const body = new Uint8Array(res.bytes.byteLength);
  body.set(res.bytes);

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": res.file.mimeType,
      "Content-Length": String(res.bytes.byteLength),
      "Content-Disposition": `attachment; filename="${res.downloadFileName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}

export async function action({ request, params }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) {
    return Response.json({ ok: false, error: "Origin doğrulaması başarısız." }, { status: 403 });
  }
  const ctx = await getAuthenticatedContext(request);
  if (!ctx) {
    return Response.json({ ok: false, error: "Kimlik doğrulaması gereklidir." }, { status: 401 });
  }

  const fileId = params.fileId;
  if (!fileId) {
    return Response.json({ ok: false, error: "Dosya kimliği eksik." }, { status: 400 });
  }

  let returnTo: string | null = null;
  if (request.method === "POST") {
    const form = await request.formData();
    const raw = form.get("returnTo")?.toString() ?? null;
    if (raw && raw.startsWith("/") && !raw.startsWith("//")) returnTo = raw;
  }

  const { db } = getLocalDatabase();
  const storage = getPrivateStorage();
  try {
    await deletePrivateFileAuthorized(db, storage, {
      fileId,
      actorUserId: ctx.user.id,
      actorRole: ctx.user.role,
      actorCustomerId: ctx.customer?.id ?? null,
      request,
    });
    if (returnTo) return redirect(returnTo);
    return Response.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Dosya silinemedi.";
    return Response.json({ ok: false, error: message }, { status: 403 });
  }
}
