import type { ActionFunctionArgs } from "react-router";
import { getLocalDatabase } from "~/server/db/client";
import { processShopierWebhook } from "~/server/repositories/orderRepository";
import { getShopierWebhookToken } from "~/server/services/shopier";

export async function loader() {
  return new Response(JSON.stringify({ ok: false, error: "Method Not Allowed" }), {
    status: 405,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== "POST") {
    return new Response(JSON.stringify({ ok: false, error: "Method Not Allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }

  // İmza doğrulaması için gövde JSON parse edilmeden ham string olarak okunur.
  const rawBody = await request.text();
  const { db } = getLocalDatabase();
  const result = await processShopierWebhook(db, {
    request,
    rawBody,
    webhookToken: getShopierWebhookToken(),
  });

  return new Response(
    JSON.stringify({
      ok: result.ok,
      processingStatus: result.processingStatus,
      message: result.message,
    }),
    {
      status: result.httpStatus,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    },
  );
}
