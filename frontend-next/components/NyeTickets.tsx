import TicketSelector from "./TicketSelector";
import { getCurrentUser } from "../lib/auth";
import type { getNyeSale } from "../lib/nye-sale";

export default async function NyeTickets({ preview, tier }: {
  preview: boolean;
  tier: Awaited<ReturnType<typeof getNyeSale>>;
}) {
  if (!tier && !preview) return (
    <section id="tickets" className="ticket-selector">
      <h2>Tickets currently unavailable</h2>
      <a href="#nye-updates">Get event updates</a>
    </section>
  );
  const user = await getCurrentUser();
  if (!tier) return <TicketSelector eventId="nye-preview" eventSlug="nye-2026" eventTitle="NYE 2026" signedIn={Boolean(user)} preview tiers={[{ id: "nye-general", name: "General admission", priceMinor: 1000, maxPerOrder: 10, remaining: null, active: true, status: "on_sale" }]} />;
  return <TicketSelector key={tier.id} eventId={tier.event_id} eventSlug="nye-2026" eventTitle="NYE 2026" signedIn={Boolean(user)} tiers={[{ id: tier.id, name: tier.name, priceMinor: 1000, maxPerOrder: tier.max_per_order, remaining: null, active: true, status: "on_sale" }]} />;
}
