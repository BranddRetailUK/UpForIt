import NyeActions from "../components/NyeActions";
import { PAST_EVENTS } from "../lib/past-events";
import Link from "next/link";
import BlackleysBucketBanner from "../components/BlackleysBucketBanner";
import CloudinaryImage from "../components/CloudinaryImage";
import { CLOUDINARY_ASSETS } from "../lib/cloudinary";
import EventUpdatesBanner from "../components/EventUpdatesBanner";
import PastEventCard from "../components/PastEventCard";
import NyeBannerPreload from "../components/NyeBannerPreload";
import NyeCountdown from "../components/NyeCountdown";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <div className="industrial-home">
      <NyeBannerPreload />
      <section className="nye-hero" aria-labelledby="home-title">
        <div className="nye-hero__speakers" aria-hidden="true" />
        <div className="nye-hero__paint" aria-hidden="true" />
        <div className="nye-hero__content">
          <CloudinaryImage className="nye-hero__brand" asset={CLOUDINARY_ASSETS.nye2026Logo} alt="UPFORIT" maxWidth={1020} sizes="(max-width: 640px) 240px, 340px" priority />
          <p className="nye-hero__eyebrow">Presents</p>
          <h1 id="home-title" className="nye-hero__title">
            <CloudinaryImage asset={CLOUDINARY_ASSETS.nye2026Title} alt="NYE 2026" sizes="(max-width: 640px) 90vw, (max-width: 1143px) 70vw, 800px" priority />
          </h1>
          <NyeCountdown />
          <p className="nye-facts">Blackley at midnight<br />31 Dec 2026 · 5pm–2am<br />McCarthys Sports Bar, Bletchley</p>
          <NyeActions />
        </div>
      </section>

      <BlackleysBucketBanner titleId="home-bucket-title" />
      <section className="bass-discover section-wrap" aria-label="Explore UPFORIT">
        <Link href="/music" className="discover-card discover-card--music"><h2>TURN IT<br /><em>UP.</em></h2><span className="discover-card__action">Music &amp; mixes </span></Link>
        <Link href="/merch" className="discover-card discover-card--merch"><h2>UP FOR IT<br /><em>CLOTHING.</em></h2><span className="discover-card__action">Shop the collection </span></Link>
      </section>
      <EventUpdatesBanner />
      <section className="bass-archive section-wrap" aria-labelledby="archive-title"><div className="bass-section-heading"><div><h2 id="archive-title">GOOD TIMES. <em>ON RECORD.</em></h2></div><Link className="industrial-link" href="/events">Event archive </Link></div><div className="past-event-list">{PAST_EVENTS.map(event => <PastEventCard key={event.slug} event={event} />)}</div></section>
    </div>
  );
}
