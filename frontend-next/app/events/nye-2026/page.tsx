import NyeBlackleyBanner from "../../../components/NyeBlackleyBanner";
import BlackleysBucketBanner from "../../../components/BlackleysBucketBanner";
import NyeTickets from "../../../components/NyeTickets";
import { getNyeSale } from "../../../lib/nye-sale";
import type { Metadata } from "next";
import EventUpdatesBanner from "../../../components/EventUpdatesBanner";
import styles from "./page.module.css";

export const dynamic = "force-dynamic";

const description = "Two rooms of underground sounds, Blackley’s Bucket from 5pm and Blackley at midnight. 31 December 2026, 5pm–2am at McCarthys Sports Bar, Bletchley.";
const shareImage = {
  url: "/brand/nye-2026/event-share.jpg",
  width: 1200,
  height: 630,
  alt: "UPFORIT NYE 2026 with Blackley at McCarthys Sports Bar, Bletchley. 31 December, 5pm–2am."
};

function ArtistList({ names, compact = false }: { names: string[]; compact?: boolean }) {
  return <ul className={`${styles.artists}${compact ? ` ${styles.mcs}` : ""}`}>{names.map(name => <li key={name}>{name}</li>)}</ul>;
}

export const metadata: Metadata = {
  title: "NYE 2026 — 31 December",
  description,
  alternates: { canonical: "/events/nye-2026" },
  openGraph: {
    title: "UPFORIT presents NYE 2026",
    description,
    type: "website",
    url: "/events/nye-2026",
    images: [shareImage]
  },
  twitter: { card: "summary_large_image", title: "UPFORIT presents NYE 2026", description, images: [shareImage] }
};

export default async function NyeEventPage({ searchParams }: { searchParams: Promise<{ preview?: string }> }) {
  const preview = process.env.NODE_ENV === "development" && (await searchParams).preview === "tickets";
  const tier = preview ? null : await getNyeSale();
  const salesOpen = Boolean(tier) || preview;
  return (
    <div className={`nye-event ${styles.event}`}>
      {preview ? <div className="nye-preview-note">LOCAL PREVIEW · Checkout disabled</div> : null}
      {salesOpen && (
        <div className={styles.mobileTicketBar}>
          <p>£10 each {(preview || (tier && tier.max_per_order >= 4)) && "· 4 for £30"}</p>
          <a href="#tickets">Get tickets</a>
        </div>
      )}
      <NyeBlackleyBanner titleId="nye-title" headingLevel="h1" priority showTicketLink={salesOpen} />
      <section className={`section-wrap nye-event__tickets ${styles.tickets}`} aria-label="NYE tickets">
        <div id="venue" className={`nye-ticket-intro ${styles.intro}`}>
          <h2><em>TICKETS</em></h2>
          <p className={styles.summary}>2 rooms of underground sounds.<br /><strong>Blackley taking us into 2027 at midnight.</strong></p>
          <p className="nye-ticket-intro__venue">McCarthys Sports Bar</p>
          <p className="nye-ticket-intro__location">4 Chandos Place<br />Bletchley, Milton Keynes, MK2 2SN</p>
          <p className="nye-ticket-intro__doors"><time dateTime="2026-12-31">31 December 2026</time> · 5pm–2am</p>
          <a className={styles.directions} href="https://www.google.com/maps/dir/?api=1&amp;destination=4+Chandos+Place+Bletchley+MK2+2SN" target="_blank" rel="noopener noreferrer">Get directions ↗</a>
          <a className={styles.directions} href="#lineup">View line-up ↓</a>
        </div>
        <NyeTickets preview={preview} tier={tier} />
        <div className={styles.more}>
          <details id="lineup" className={styles.lineup} open>
            <summary><span>Explore the line-up</span><span className={styles.toggle} aria-hidden="true" /></summary>
            <div className={styles.rooms}>
              <div>
                <h3>Main room</h3>
                <p className={styles.headliner}>BLACKLEY <span>Midnight set</span></p>
                <ArtistList names={["Garon T b2b Danny Darko", "Spektral", "Misty", "Locked in Chaos", "Sinik", "Deechase", "Jake Hypastep"]} />
                <h4>MCs</h4>
                <ArtistList compact names={["Big G", "E Dappa", "Treble", "Ashman", "Danzee", "Razor"]} />
              </div>
              <div>
                <h3>Room 2 · The Balcony</h3>
                <ArtistList names={["Scott Charles", "Ben Miszty", "Slumberjack", "Diatribe showcase"]} />
              </div>
            </div>
          </details>
          <details className={styles.lineup}>
            <summary>Plan your night<span className={styles.toggle} aria-hidden="true" /></summary>
            <div className={styles.guide}>
              <p>Doors open at 5pm on 31 December. Blackley’s Bucket runs from 5–7pm. Blackley plays at midnight and the night ends at 2am on 1 January.</p>
              <p>We’ll email your tickets after payment. Check your junk folder if they haven’t arrived.</p>
              <p>You must be 18 or over and show ID at the door. Last entry is midnight.</p>
              <p>For accessibility enquiries, <a href="mailto:info@upforitevents.co.uk?subject=NYE%20venue%20question">ask the events team</a> before booking.</p>
            </div>
          </details>
          {salesOpen && <a className={styles.facebook} href="#tickets">Back to tickets</a>}
          <a className={styles.facebook} href="https://www.facebook.com/events/2196247674321387/" target="_blank" rel="noopener noreferrer">View Facebook event</a>
        </div>
      </section>
      <BlackleysBucketBanner titleId="bucket-promo-title" />
      <EventUpdatesBanner id="nye-updates" />
    </div>
  );
}
