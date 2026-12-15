"use client";

import Link from "next/link";
import { checkoutAdmissions, stepAdmissions, ticketPrice, ticketPriceLines } from "../lib/ticket-pricing";
import { useEffect, useRef, useState } from "react";
import { useMetaTracking } from "./MetaTrackingProvider";
import TicketLaunchCountdown from "./TicketLaunchCountdown";
import TicketMerchPromoBanner from "./TicketMerchPromoBanner";

type Tier = {
  id: string;
  name: string;
  priceMinor: number;
  maxPerOrder: number;
  remaining: number | null;
  active: boolean;
  status: "on_sale" | "sold_out" | "upcoming";
};

export default function TicketSelector({
  eventId,
  eventTitle,
  tiers,
  signedIn,
  eventSlug,
  preview = false
}: {
  eventId: string;
  eventTitle: string;
  tiers: Tier[];
  signedIn: boolean;
  eventSlug: string;
  preview?: boolean;
}) {
  const { consent, createEventId, getBrowserContext, track } = useMetaTracking();
  const viewContentTracked = useRef("");
  const [quantities, setQuantities] = useState<Record<string, number>>(() => Object.fromEntries(
    tiers.filter((tier) => tier.active).map((tier) => [tier.id, 1])
  ));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [finishedOrder,setFinishedOrder]=useState<string|null>(null);
  const [pendingGuestOrder, setPendingGuestOrder] = useState<string | null>(null);
  const [showGuest, setShowGuest] = useState(false);
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const guestToken = useRef("");
  const [showAccountPrompt, setShowAccountPrompt] = useState(false);
  const accountPromptRef = useRef<HTMLDivElement>(null);
  const [verificationRequired, setVerificationRequired] = useState(false);
  const activeTiers = tiers.filter((tier) => tier.active);
  const prices = activeTiers.map(tier => ticketPrice(eventSlug, tier.priceMinor, quantities[tier.id] ?? 0));
  const nye = eventSlug === "nye-2026";
  const groupOffer = nye && activeTiers.some(t => Math.min(t.maxPerOrder, t.remaining ?? Infinity) >= 4);
  const count = prices.reduce((sum, price) => sum + price.quantity, 0);
  const free = prices.reduce((sum, price) => sum + price.freeQuantity, 0);
  const savings = prices.reduce((sum, price) => sum + price.discountMinor, 0);
  const paid = count - free;
  const firstTicket = nye && !preview && count === 0
    ? activeTiers.find(tier => tier.status === "on_sale" && Math.min(tier.maxPerOrder, tier.remaining ?? Infinity) > 0)
    : undefined;
  const ticketCount = `${count} ticket${count === 1 ? "" : "s"}`;
  const guestNameRef = useRef<HTMLInputElement>(null);
  const total = prices.reduce((sum, price) => sum + price.totalMinor, 0);

  useEffect(() => {
    if (preview || consent !== "granted" || viewContentTracked.current === eventId) return;
    track("ViewContent", {
      content_ids: tiers.map((tier) => tier.id),
      content_name: eventTitle,
      content_category: "event tickets",
      content_type: "product"
    });
    viewContentTracked.current = eventId;
  }, [consent, eventId, eventTitle, tiers, track, preview]);

  const checkoutInFlight = useRef(false);
  const checkoutKey = useRef<{selection: string; key: string} | null>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(`tickets:${eventId}`) || "null");
      if (saved?.quantities) setQuantities(Object.fromEntries(tiers.filter(t => t.active).map(t => {
        const maximum = Math.min(t.maxPerOrder, t.remaining ?? t.maxPerOrder);
        const value = Number(saved.quantities[t.id]);
        const quantity = Number.isSafeInteger(value) ? Math.max(0, Math.min(maximum, value)) : 0;
        return [t.id, checkoutAdmissions(eventSlug, quantity, maximum)];
      })));
      if (saved?.checkoutKey) checkoutKey.current = saved.checkoutKey;
    } catch {}
  }, [eventId]);
  useEffect(() => {
    try { sessionStorage.setItem(`tickets:${eventId}`, JSON.stringify({quantities, checkoutKey: checkoutKey.current})); } catch {}
  }, [quantities, eventId]);

  async function checkout(asGuest = false) {
    if (!signedIn && !asGuest) {
      setShowAccountPrompt(true);
      requestAnimationFrame(() => {
        accountPromptRef.current?.focus({ preventScroll: true });
        accountPromptRef.current?.scrollIntoView({ block: "center" });
      });
      return;
    }
    if (preview) { setError("Ticket checkout is not open yet. Please check back when tickets go live."); return; }
    if (checkoutInFlight.current) return;
    checkoutInFlight.current = true;
    setBusy(true);
    setError("");
    if(finishedOrder){checkoutKey.current=null;setFinishedOrder(null);}
    try {
      if (asGuest && !guestToken.current) {
        guestToken.current = sessionStorage.getItem("upforit:guest-token") || (crypto.randomUUID()+crypto.randomUUID()).replace(/-/g, "");
        sessionStorage.setItem("upforit:guest-token",guestToken.current);
      }
      const eventID = createEventId("ticket_checkout");
      const selected = activeTiers
        .map((tier) => ({ tier, quantity: quantities[tier.id] ?? 0 }))
        .filter(({ quantity }) => quantity > 0);
      const selection = JSON.stringify(selected.map(({tier, quantity}) => [tier.id, quantity]));
      if (checkoutKey.current?.selection !== selection) checkoutKey.current = {selection, key: crypto.randomUUID()};
      try { sessionStorage.setItem(`tickets:${eventId}`, JSON.stringify({quantities, checkoutKey: checkoutKey.current})); } catch {}
      const response = await fetch("/api/tickets/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: checkoutKey.current.key,
          ...(asGuest ? {guest:{name:guestName,email:guestEmail},guestToken:guestToken.current} : {}),
          items: selected.map(({ tier, quantity }) => ({ ticketTypeId: tier.id, quantity })),
          meta: getBrowserContext(eventID)
        })
      });
      const result = (await response.json()) as { pendingOrderId?:string; url?: string; error?: string; verificationRequired?:boolean; code?:string; canStartNew?:boolean; orderId?:string; message?:string; confirmationUrl?:string };
      setVerificationRequired(Boolean(result.verificationRequired));
      setPendingGuestOrder(result.pendingOrderId ?? null);
      if(result.code==='checkout_finished'&&result.canStartNew&&result.orderId)setFinishedOrder(result.orderId);
      if(result.confirmationUrl){window.location.assign(result.confirmationUrl);return;}
      if (!response.ok || !result.url) throw new Error(result.message || result.error || "Checkout could not be started.");
      track("InitiateCheckout", {
        content_ids: selected.map(({ tier }) => tier.id),
        content_name: eventTitle,
        content_category: "event tickets",
        content_type: "product",
        contents: selected.flatMap(({ tier, quantity }) => ticketPriceLines(eventSlug, tier.name, tier.priceMinor, quantity).map(line => ({
          id: tier.id,
          quantity: line.quantity,
          item_price: line.unitPriceMinor / 100
        }))),
        num_items: selected.reduce((sum, item) => sum + item.quantity, 0),
        value: total / 100,
        currency: "GBP"
      }, eventID);
      window.location.assign(result.url);
    } catch (checkoutError) {
      setError(checkoutError instanceof Error ? checkoutError.message : "Checkout could not be started.");
      setBusy(false);
      checkoutInFlight.current = false;
    }
  }

  async function recoverGuest(action: "resume" | "cancel") {
    if (!pendingGuestOrder || busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/tickets/orders/${pendingGuestOrder}/checkout`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action})});
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to check this booking.");
      if (result.url) {window.location.assign(result.url);return;}
      if (result.confirmationUrl) {window.location.assign(result.confirmationUrl);return;}
      if (result.code === "checkout_finished") {setPendingGuestOrder(null);checkoutKey.current=null;setError("Previous checkout has ended. You can continue with your selection.");}
      else setError(result.message || "Your checkout is being checked. Please try again shortly.");
    } catch(error) {setError(error instanceof Error ? error.message : "Unable to check this booking.");}
    finally {setBusy(false);}
  }

  return (
    <section className="ticket-selector" id="tickets" aria-label="Select tickets">
      {eventSlug !== "nye-2026" ? <h2>Tickets</h2> : null}
      {nye ? (
        <div className="nye-ticket-offer">
          <strong>£10 each{groupOffer && " · 4 for £30"}</strong>
          {groupOffer && <p>We automatically add 1 free ticket for every 3 you buy.</p>}
        </div>
      ) : <TicketMerchPromoBanner compact />}
      <div className="ticket-tier-list">
        {tiers.map((tier) => {
          const maximum = Math.min(tier.maxPerOrder, tier.remaining ?? tier.maxPerOrder);
          const quantity = quantities[tier.id] ?? 0;
          const displayedQuantity = groupOffer && tier.active
            ? ticketPrice(eventSlug, tier.priceMinor, quantity).paidQuantity
            : quantity;
          const status = tier.status === "sold_out"
            ? "Sold out"
            : null;
          return (
          <div className={`ticket-tier ticket-tier--${tier.status}${tier.active ? "" : " is-inactive"}${tier.status === "sold_out" ? " is-sold-out" : ""}${tier.status === "upcoming" ? " has-coming-soon" : ""}`} key={tier.id}>
            <span className="ticket-tier__copy">
              <strong className="ticket-tier__name">{groupOffer ? "Paid tickets" : tier.name}</strong>
              {status ? <small className="ticket-tier__status">{status}</small> : null}
            </span>
            <strong className="ticket-tier__price">£{(tier.priceMinor / 100).toFixed(2)}{groupOffer && " each"}</strong>
            {tier.active ? (
              <div className="ticket-tier__quantity" role="group" aria-label={`${groupOffer ? "paid ticket" : tier.name} quantity`}>
                <button
                  type="button"
                  aria-label={`Decrease ${groupOffer ? "paid ticket" : tier.name} quantity`}
                  disabled={busy || quantity === 0}
                  onClick={() => setQuantities((current) => ({
                    ...current,
                    [tier.id]: stepAdmissions(eventSlug, current[tier.id] ?? 1, maximum, -1)
                  }))}
                >
                  −
                </button>
                <output aria-live={nye ? "off" : "polite"} aria-label={`${groupOffer ? "Paid" : tier.name} ticket count`}>{displayedQuantity}</output>
                <button
                  type="button"
                  aria-label={`Increase ${groupOffer ? "paid ticket" : tier.name} quantity`}
                  disabled={busy || quantity >= maximum}
                  onClick={() => setQuantities((current) => ({
                    ...current,
                    [tier.id]: stepAdmissions(eventSlug, current[tier.id] ?? 1, maximum, 1)
                  }))}
                >
                  +
                </button>
              </div>
            ) : null}
            {nye && tier.active && maximum >= 4 && quantity < 4 && (
              <button className="nye-group" type="button" disabled={busy}
                onClick={() => setQuantities(current => ({ ...current, [tier.id]: 4 }))}>
                Get 4 for £30
              </button>
            )}
            {tier.status === "upcoming" ? <span className="ticket-tier__coming-soon">Coming soon</span> : null}
          </div>
          );
        })}
      </div>
      <div role="status" aria-atomic="true">
        {free > 0 && (
          <div className="nye-breakdown">
            <div className="nye-paid-line"><span>{paid} paid tickets × £10</span><span>£{(total / 100).toFixed(2)}</span></div>
            <div className="nye-bonus"><span>+ {free} free ticket{free === 1 ? "" : "s"}</span><span>You save £{savings / 100}</span></div>
          </div>
        )}
        <div className="ticket-selector__total">
          <span>{nye ? `${ticketCount} total` : "Total"}</span>
          <strong>£{(total / 100).toFixed(2)}</strong>
        </div>
      </div>
      {error ? <p className="form-message form-message--error" role="alert">{error}</p> : null}
      {finishedOrder && signedIn ? <p><Link href={`/account/orders/${finishedOrder}`}>View previous order</Link>. Choose “Start a new purchase” only if you want another order.</p> : null}
      {pendingGuestOrder && <div className="ticket-guest-recovery"><button className="ticket-guest-continue" type="button" disabled={busy} onClick={() => recoverGuest("resume")}>Resume previous checkout</button><button className="ticket-guest-toggle" type="button" disabled={busy} onClick={() => recoverGuest("cancel")}>Cancel previous unpaid checkout</button></div>}
      {verificationRequired ? <button disabled={busy} onClick={async()=>{setBusy(true);try{const response=await fetch('/api/auth/resend-verification',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({next:`/events/${eventSlug}#tickets`})});const result=await response.json();setError(response.ok?'Verification email queued. Check your inbox.':result.error);}finally{setBusy(false);}}}>Resend verification email</button> : null}
      {(!showAccountPrompt || firstTicket) && <div className="ticket-selector__action">
        <button className="pop-button pop-button--yellow" type="button" disabled={busy || (total === 0 && !firstTicket)}
          onClick={() => {
            if (firstTicket) {
              setQuantities(current => ({ ...current, [firstTicket.id]: 1 }));
              return;
            }
            void checkout();
          }}>
          {firstTicket ? "Add your first ticket" : preview && process.env.NODE_ENV === "development" ? "Buy tickets (preview)" : preview && eventSlug === "nye-2026" ? <TicketLaunchCountdown /> : preview ? "Checkout opens when tickets go live" : busy ? "Opening checkout…" : finishedOrder ? "Start a new purchase" : nye ? `Continue with ${ticketCount} · £${total / 100}` : "Buy tickets"}
        </button>
      </div>}
      {showAccountPrompt && !firstTicket && <div className="ticket-account-prompt" ref={accountPromptRef} tabIndex={-1} role="region" aria-labelledby="ticket-account-title">
        <h3 id="ticket-account-title">{preview ? "Create your account" : "Choose how to check out"}</h3>
        {preview && <p>Sign up now so you’re ready when tickets go live.</p>}
        {!preview && <>
          <button className="ticket-guest-continue guest-choice" type="button" aria-expanded={showGuest}
            disabled={busy} aria-controls={showGuest ? `guest-${eventId}` : undefined}
            onClick={() => {
              setShowGuest(!showGuest);
              if (!showGuest) requestAnimationFrame(() => {
                guestNameRef.current?.focus({ preventScroll: true });
                guestNameRef.current?.scrollIntoView({ block: "center" });
              });
            }}>
            {showGuest ? "Hide guest details" : "Continue as guest"}
          </button>
          {showGuest && <form id={`guest-${eventId}`} className="ticket-guest-form" onSubmit={event => {event.preventDefault();void checkout(true);}}>
            <label htmlFor={`guest-name-${eventId}`}>Full name</label>
            <input ref={guestNameRef} id={`guest-name-${eventId}`} name="name" autoComplete="name" required minLength={2} maxLength={80} value={guestName} onChange={event => setGuestName(event.target.value)} placeholder="Your full name" disabled={busy} />
            <label htmlFor={`guest-email-${eventId}`}>Email address</label>
            <input id={`guest-email-${eventId}`} name="email" type="email" autoComplete="email" required maxLength={254} value={guestEmail} onChange={event => setGuestEmail(event.target.value)} placeholder="you@example.com" disabled={busy} />
            <p>We’ll send your tickets and booking confirmation here.</p>
            <button className="ticket-guest-continue" type="submit" disabled={busy || total === 0}>{busy ? "Opening checkout…" : finishedOrder ? "Start a new guest purchase" : `Continue to payment · £${(total / 100).toFixed(2)}`}</button>
          </form>}
        </>}
        <div className="ticket-auth-links">
          <Link href={`/account/login?next=${encodeURIComponent(`/events/${eventSlug}#tickets`)}`}>Sign in</Link>
          <Link href={`/account/signup?next=${encodeURIComponent(`/events/${eventSlug}#tickets`)}`}>Create account</Link>
        </div>
        {nye && !preview && <p><strong>Entering Blackley’s Bucket?</strong><br />Sign in or create an account before buying your ticket. <Link href="/events/nye-2026/blackleys-bucket">How to enter</Link></p>}
      </div>}
      {nye && <p className="nye-entry-rules">18+ · ID required at the door<span className="nye-rule-divider"> · </span><span>Last entry midnight</span></p>}
      <p className="ticket-selector__support">
        Need help? <a href="mailto:info@upforitevents.co.uk">Email the team</a>
      </p>
    </section>
  );
}
