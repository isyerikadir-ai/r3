import { useEffect, useRef } from "react";

interface TurnstileWidgetProps {
  siteKey: string | null | undefined;
  action?: string;
}

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: "dark" | "light" | "auto";
          action?: string;
        },
      ) => string;
      remove?: (widgetId: string) => void;
    };
  }
}

/**
 * Cloudflare Turnstile istemci bileşeni.
 * Site key yapılandırılmışsa Turnstile aracını render eder; yerel geliştirmede sahte doğrulama göstermez.
 */
export function TurnstileWidget({ siteKey, action }: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!siteKey || typeof window === "undefined") return;

    let widgetId: string | null = null;
    const mountWidget = () => {
      if (containerRef.current && window.turnstile && !widgetId) {
        widgetId = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: "dark",
          action,
        });
      }
    };

    if (window.turnstile) {
      mountWidget();
    } else {
      const existingScript = document.querySelector<HTMLScriptElement>(
        'script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]',
      );
      if (!existingScript) {
        const script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.onload = mountWidget;
        document.head.appendChild(script);
      } else {
        existingScript.addEventListener("load", mountWidget);
      }
    }

    return () => {
      if (widgetId && window.turnstile?.remove) {
        window.turnstile.remove(widgetId);
      }
    };
  }, [siteKey, action]);

  if (!siteKey) {
    return (
      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-3 py-2 text-xs text-[var(--color-text-muted)]">
        Cloudflare Turnstile Site Key henüz yapılandırılmadı; sunucu doğrulaması aktif edildiğinde bot kontrolü bu alanda görünür.
      </div>
    );
  }

  return <div ref={containerRef} className="min-h-[65px]" />;
}
