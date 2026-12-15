"use client";

import Link from "next/link";
import { clearOrderAttribution, rememberOrderAttribution } from "../lib/order-attribution-client";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from "react";
import {
  createMetaEventId,
  deleteMetaAttributionCookies,
  getMetaBrowserContext,
  persistMetaConsent,
  rememberMetaClick,
  readMetaConsent
} from "../lib/meta-client";
import {
  isMetaConsentLandingPath,
  shouldSendMetaBrowserEvent,
  type MetaBrowserContext,
  type MetaConsent,
  type MetaEventParameters
} from "../lib/meta-shared";

type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue?: unknown[][];
  loaded?: boolean;
  version?: string;
  push?: (...args: unknown[]) => void;
};

declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
  }
}

type MetaTrackingContextValue = {
  consent: MetaConsent;
  createEventId: (prefix: string) => string;
  getBrowserContext: (eventId: string) => MetaBrowserContext;
  merchTrackingEnabled: boolean;
  openSettings: () => void;
  track: (eventName: string, parameters?: MetaEventParameters, eventId?: string) => string;
};

const MetaTrackingContext = createContext<MetaTrackingContextValue | null>(null);
const initializedPixelIds = new Set<string>();
let lastPageViewPath = "";

function installPixel(pixelId: string) {
  if (!pixelId || typeof window === "undefined") return;
  if (!window.fbq) {
    const fbq: Fbq = (...args: unknown[]) => {
      if (fbq.callMethod) fbq.callMethod(...args);
      else fbq.queue?.push(args);
    };
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = "2.0";
    fbq.queue = [];
    window.fbq = fbq;
    window._fbq = fbq;
  }
  if (!document.querySelector('script[data-upforit-meta-pixel="true"]')) {
    const script = document.createElement("script");
    script.async = true;
    script.src = "https://connect.facebook.net/en_US/fbevents.js";
    script.dataset.upforitMetaPixel = "true";
    document.head.appendChild(script);
  }
  window.fbq("consent", "grant");
  if (!initializedPixelIds.has(pixelId)) {
    window.fbq("init", pixelId);
    initializedPixelIds.add(pixelId);
  }
}

function containsSensitiveQuery(pathname: string) {
  if (typeof window === "undefined" || !window.location.search) return false;
  return ["/cart/confirmation", "/tickets/confirmation", "/account/reset-password"].includes(pathname);
}

export function MetaTrackingProvider({
  children,
  pixelId,
  merchTrackingEnabled
}: {
  children: React.ReactNode;
  pixelId: string;
  merchTrackingEnabled: boolean;
}) {
  const pathname = usePathname();
  const [consent, setConsent] = useState<MetaConsent>("unknown");
  const [ready, setReady] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    rememberMetaClick();
    setConsent(readMetaConsent());
    setReady(true);
  }, []);

  useEffect(() => {
    rememberMetaClick();
    if (consent !== "granted" || !pixelId) return;
    installPixel(pixelId);
    if (containsSensitiveQuery(pathname)) return;
    const pagePath = pathname || window.location.pathname;
    if (lastPageViewPath === pagePath) return;
    window.fbq?.("track", "PageView");
    lastPageViewPath = pagePath;
  }, [consent, pathname, pixelId]);

  useEffect(() => {
    if (ready) rememberOrderAttribution();
  }, [ready, consent, pathname]);

  const chooseConsent = useCallback((next: Exclude<MetaConsent, "unknown">) => {
    persistMetaConsent(next);
    rememberMetaClick();
    if (next === "denied") clearOrderAttribution();
    else rememberOrderAttribution();
    setConsent(next);
    setSettingsOpen(false);
    if (next === "denied") {
      window.fbq?.("consent", "revoke");
      deleteMetaAttributionCookies();
    }
  }, []);

  const track = useCallback((eventName: string, parameters: MetaEventParameters = {}, eventId?: string) => {
    const resolvedEventId = eventId || createMetaEventId(eventName);
    if (!shouldSendMetaBrowserEvent(parameters, merchTrackingEnabled)) return resolvedEventId;
    if (readMetaConsent() !== "granted" || !pixelId) return resolvedEventId;
    installPixel(pixelId);
    window.fbq?.("track", eventName, parameters, { eventID: resolvedEventId });
    return resolvedEventId;
  }, [merchTrackingEnabled, pixelId]);

  const value = useMemo<MetaTrackingContextValue>(() => ({
    consent,
    createEventId: createMetaEventId,
    getBrowserContext: getMetaBrowserContext,
    merchTrackingEnabled,
    openSettings: () => setSettingsOpen(true),
    track
  }), [consent, merchTrackingEnabled, track]);

  const showBanner = ready && (settingsOpen || (consent === "unknown" && !!pixelId && isMetaConsentLandingPath(pathname)));

  return (
    <MetaTrackingContext.Provider value={value}>
      {showBanner ? (
        <section className={settingsOpen ? "cookie-banner" : "cookie-banner cookie-banner--initial"} role="dialog" aria-modal="false" aria-labelledby="cookie-banner-title">
          <div>

            <h2 id="cookie-banner-title">Allow cookies?</h2>
            <p>
              We use optional cookies to understand how you use our website and measure our advertising. You can accept or decline these cookies.
            </p>
            <Link href="/privacy">Privacy</Link>
          </div>
          <div className="cookie-banner__actions">
            <button className="pop-button pop-button--yellow" type="button" onClick={() => chooseConsent("granted")}>Accept</button>
            <button className="pop-button cookie-banner__decline" type="button" onClick={() => chooseConsent("denied")}>Decline</button>
            {consent !== "unknown" ? (
              <button className="text-button" type="button" onClick={() => setSettingsOpen(false)}>Keep current choice</button>
            ) : null}
          </div>
        </section>
      ) : null}
      {children}
    </MetaTrackingContext.Provider>
  );
}

export function useMetaTracking() {
  const value = useContext(MetaTrackingContext);
  if (!value) throw new Error("useMetaTracking must be used inside MetaTrackingProvider");
  return value;
}
