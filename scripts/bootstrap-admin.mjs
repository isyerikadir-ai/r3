import console from "node:console";
import process from "node:process";
import { createServer } from "vite";

async function main() {
  const email = process.env.POK_ADMIN_EMAIL?.trim();
  const password = process.env.POK_ADMIN_PASSWORD;
  const firstName = process.env.POK_ADMIN_FIRST_NAME?.trim() || "POK";
  const lastName = process.env.POK_ADMIN_LAST_NAME?.trim() || "Yönetici";

  if (!email || !password) {
    console.error(
      "Kullanım: POK_ADMIN_EMAIL=... POK_ADMIN_PASSWORD=... npm run admin:bootstrap",
    );
    process.exitCode = 1;
    return;
  }

  if (password.length < 10) {
    console.error("Hata: İlk yönetici parolası en az 10 karakter olmalıdır.");
    process.exitCode = 1;
    return;
  }

  const vite = await createServer({
    server: { middlewareMode: true },
    appType: "custom",
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const { getLocalDatabase } = await vite.ssrLoadModule(
      "/app/server/db/client.ts",
    );
    const { ensureInitialAdminAccount } = await vite.ssrLoadModule(
      "/app/server/auth/adminSeed.ts",
    );

    const { adapter } = getLocalDatabase();
    const result = await ensureInitialAdminAccount({
      adapter,
      email,
      password,
      firstName,
      lastName,
    });

    console.log(
      JSON.stringify({
        ok: true,
        userId: result.userId,
        created: result.created,
        email,
      }),
    );

    adapter.close();
  } finally {
    await vite.close();
  }
}

main().catch((err) => {
  console.error("Admin bootstrap hatası:", err);
  process.exitCode = 1;
});
