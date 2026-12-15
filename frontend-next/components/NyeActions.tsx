import Link from "next/link";
import { getNyeSale } from "../lib/nye-sale";

export default async function NyeActions() {
  const sale = await getNyeSale();
  return (
    <div className="industrial-actions nye-hero__actions">
      {sale && <Link className="industrial-button" href="/events/nye-2026#tickets">
        NYE tickets · £10{sale.max_per_order >= 4 && " / 4 for £30"}
      </Link>}
      <Link className={sale ? "industrial-link" : "industrial-button"} href="/events/nye-2026#venue">Line-up &amp; venue</Link>
    </div>
  );
}
