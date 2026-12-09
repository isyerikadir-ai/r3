import type { ReactNode } from "react";
import {
  isRouteErrorResponse,
  Link,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";
import "./app.css";
import { ToastProvider } from "./components/ui";

export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="tr">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#0B0B0B" />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <Meta />
        <Links />
      </head>
      <body className="bg-[var(--color-background)] text-[var(--color-text)] antialiased">
        <ToastProvider>{children}</ToastProvider>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: { error: unknown }) {
  let title = "Beklenmeyen bir hata oluştu";
  let detail = "İşlem sırasında teknik bir aksaklık yaşandı.";

  if (isRouteErrorResponse(error)) {
    title = error.status === 404 ? "Sayfa Bulunamadı (404)" : `Hata (${error.status})`;
    detail =
      error.status === 404
        ? "Aradığınız sayfa taşınmış veya henüz oluşturulmamış olabilir."
        : error.statusText || detail;
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4 bg-[var(--color-background)] text-[var(--color-text)]">
      <div className="max-w-md w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 text-center space-y-4">
        <span className="inline-flex items-center justify-center px-3 py-1 rounded-full text-xs font-bold bg-[#2B2400] text-[var(--color-primary)] border border-[#665500]">
          POK.COM.TR
        </span>
        <h1 className="text-xl font-bold">{title}</h1>
        <p className="text-sm text-[var(--color-text-muted)]">{detail}</p>
        <Link
          to="/"
          className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] text-sm font-semibold hover:bg-[var(--color-primary-hover)]"
        >
          Ana Sayfaya Dön
        </Link>
      </div>
    </main>
  );
}
