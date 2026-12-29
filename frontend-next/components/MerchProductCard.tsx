import Link from "next/link";
import { formatMerchMoney, type MerchProduct } from "../lib/merch";
import { splitMerchProductTitle } from "../lib/product-title";
import MerchImage from "./MerchImage";
import TransparentMerchMedia from "./TransparentMerchMedia";
import {transparentMerchImage} from "../lib/transparent-merch";

export default function MerchProductCard({
  product,
  headingLevel: Heading = "h2",
  priority = false
}: {
  product: MerchProduct;
  headingLevel?: "h2" | "h3";
  priority?: boolean;
}) {
  const { mainTitle, subtitle } = splitMerchProductTitle(product.title);
  const marked = transparentMerchImage(product.images[0]);
  const secondaryImage = marked ? undefined : product.images[1];

  return (
    <Link className={`merch-card${secondaryImage ? " has-secondary-image" : ""}`} href={`/merch/${product.slug}`}>
      <div className={`merch-card__image${marked ? " merch-card__image--transparent" : ""}`}>
        {marked ? <TransparentMerchMedia views={[marked]} initialView={marked.view} title={product.title} card priority={priority} /> : <><MerchImage
          src={product.images[0]?.src || ""}
          alt={product.images[0]?.alt || product.title}
          className="merch-card__image-primary"
          sizes="(max-width: 900px) 50vw, 360px"
          priority={priority}
        />
        {secondaryImage ? (
          <MerchImage
            src={secondaryImage.src}
            alt=""
            className="merch-card__image-secondary"
            sizes="(max-width: 900px) 50vw, 360px"
          />
        ) : null}</>}
      </div>
      <div className="merch-card__copy">
        <Heading className={subtitle ? "merch-card__heading--split" : undefined}>
          <span className="merch-card__title-main">{mainTitle}</span>
          {subtitle && <span className="merch-card__title-subtitle">{subtitle}</span>}
        </Heading>
        <p>{formatMerchMoney(product.priceMinor, product.currency)}</p>
      </div>
    </Link>
  );
}
