import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./app/server/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.POK_DB_PATH || "./data/pok.local.sqlite",
  },
});
