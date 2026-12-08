"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { formatLkr, discountPercentage } from "@/lib/money";
import { productSchema, type PublicProduct } from "../contracts";
import { availableVariant, enquiryUrl, galleryForColour } from "../model";
import { MediaImage } from "./media-image";
import { Icon } from "./icons";
import {AddToCart} from "@/features/commerce/components/add-to-cart";

export function ProductDetail({
  product: p,
  phone,
  canonicalUrl,
  replaceVariant,
  initialQuantity,
}: {
  product: PublicProduct;
  phone: string;
  canonicalUrl: string;
  replaceVariant?: string;
  initialQuantity?: number;
}) {
  const initialColour =
    p.colours.find((c) =>
      p.variants.some((v) => v.colour_id === c.id && v.available > 0),
    ) ?? p.colours[0];
  const [colour, setColour] = useState(initialColour?.id ?? ""),
    [size, setSize] = useState(""),
    [index, setIndex] = useState(0);
  const [variants, setVariants] = useState(p.variants),
    [checking, setChecking] = useState(true),
    [failed, setFailed] = useState(false),
    [retry, setRetry] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null),
    gallery = galleryForColour(p.images, colour),
    current = gallery[index] ?? gallery[0];
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    async function refresh() {
      setChecking(true);
      try {
        const response = await fetch(
          `/api/catalogue/availability/${encodeURIComponent(p.slug)}`,
          {
            cache: "no-store",
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(10000),
            ]),
          },
        );
        if (!response.ok) throw new Error("Unavailable");
        const next = productSchema.shape.variants.parse(
          (await response.json()).variants,
        );
        if (!active) return;
        setVariants(next);
        setFailed(false);
        if (
          size &&
          !next.some(
            (v) =>
              v.colour_id === colour && v.size_id === size && v.available > 0,
          )
        )
          setSize("");
      } catch {
        if (active) setFailed(true);
      } finally {
        if (active) setChecking(false);
      }
    }
    void refresh();
    const interval = setInterval(() => void refresh(), 30000);
    const visible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", visible);
    return () => {
      active = false;
      controller.abort();
      clearInterval(interval);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [p.slug, colour, size, retry]);
  const selected = availableVariant({ ...p, variants }, colour, size),
    colourName = p.colours.find((c) => c.id === colour)?.name ?? "";
  const price = selected?.price_override ?? p.discounted_price ?? p.base_price;
  const sale = !selected?.price_override && p.discounted_price;
  const enquiry =
    selected && !checking && !failed
      ? enquiryUrl({
          phone,
          name: p.name,
          colour: colourName,
          size: selected.size_name,
          price: formatLkr(price),
          url: canonicalUrl,
        })
      : null;
  const applicable = variants.filter((v) => v.colour_id === colour);
  const changeImage = (step: number) =>
    setIndex((i) => (i + step + gallery.length) % Math.max(1, gallery.length));
  return (
    <div className="product-detail">
      <section className="product-gallery" aria-label="Product photographs">
        <button
          className="gallery-main"
          onClick={() => {
            setLightboxOpen(true);
            dialog.current?.showModal();
          }}
          disabled={!current}
          aria-label="Open full-screen product image"
        >
          {current ? (
            <MediaImage
              key={current.id}
              id={current.id}
              alt={current.alt_text}
              large
              priority
            />
          ) : (
            <span className="media-placeholder">
              No photograph for this colour yet
            </span>
          )}
          <span className="gallery-zoom">
            {current ? "View full image +" : "Gallery coming soon"}
          </span>
        </button>
        <div className="gallery-thumbnails">
          {gallery.map((image, i) => (
            <button
              key={image.id}
              onClick={() => setIndex(i)}
              aria-label={`Show image ${i + 1}`}
              aria-pressed={i === index}
            >
              {<MediaImage id={image.id} alt={image.alt_text} />}
            </button>
          ))}
        </div>
        <p className="gallery-caption">
          {colourName}{" "}
          {gallery.length > 0 ? `/ ${index + 1} of ${gallery.length}` : ""}
        </p>
        <dialog
          ref={dialog}
          onClose={() => setLightboxOpen(false)}
          className="gallery-lightbox"
          aria-label={`${p.name} photographs`}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") {
              e.preventDefault();
              changeImage(1);
            }
            if (e.key === "ArrowLeft") {
              e.preventDefault();
              changeImage(-1);
            }
          }}
        >
          <button
            className="lightbox-close store-icon"
            aria-label="Close full-screen image"
            onClick={() => dialog.current?.close()}
          >
            <Icon name="close" />
          </button>
          <div className="lightbox-image">
            {lightboxOpen && current && (
              <MediaImage
                key={current.id}
                id={current.id}
                alt={current.alt_text}
                large
                priority
              />
            )}
          </div>
          <div className="lightbox-controls">
            <button onClick={() => changeImage(-1)} aria-label="Previous image">
              ←
            </button>
            <span>
              {index + 1} / {gallery.length}
            </span>
            <button onClick={() => changeImage(1)} aria-label="Next image">
              →
            </button>
          </div>
        </dialog>
      </section>
      <section className="product-information">
        <p className="store-eyebrow">
          {p.brand ? (
            <Link href={`/brands/${p.brand.slug}`}>{p.brand.name}</Link>
          ) : (
            "The LOHAS selection"
          )}
        </p>
        <h1>{p.name}</h1>
        <div className="detail-price">
          <span>{formatLkr(price)}</span>
          {sale && (
            <>
              <del>{formatLkr(p.base_price)}</del>
              <span className="detail-saving">
                Save {discountPercentage(p.base_price, p.discounted_price!)}%
              </span>
            </>
          )}
        </div>
        <p className="price-caption">All prices in Sri Lankan rupees.</p>
        {p.description && (
          <p className="product-description">{p.description}</p>
        )}
        <fieldset className="variant-fieldset">
          <legend>
            Colour <span>{colourName}</span>
          </legend>
          <div className="colour-options">
            {p.colours.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-label={`Colour: ${c.name}`}
                aria-pressed={colour === c.id}
                onClick={() => {
                  if (colour === c.id) return;
                  setColour(c.id);
                  setSize("");
                  setIndex(0);
                  setChecking(true);
                }}
              >
                <span style={{ backgroundColor: c.hex_code ?? "#dedbd5" }} />
                {c.name}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="variant-fieldset">
          <legend>
            Size <span>{selected?.size_name ?? "Choose your fit"}</span>
          </legend>
          <div className="size-options">
            {applicable.map((v) => (
              <button
                key={v.id}
                type="button"
                aria-label={`Size ${v.size_name}${v.available === 0 ? ", out of stock" : ""}`}
                disabled={v.available === 0 || checking || failed}
                aria-pressed={size === v.size_id}
                className={v.available === 0 ? "size-unavailable" : ""}
                onClick={() => {
                  if (size === v.size_id) return;
                  setSize(v.size_id);
                  setChecking(true);
                }}
              >
                {v.size_name}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="variant-status" role="status" aria-live="polite">
          {checking ? (
            <p>Checking availability…</p>
          ) : failed ? (
            <p>
              Availability could not be refreshed.{" "}
              <button
                className="store-text-link"
                onClick={() => setRetry((r) => r + 1)}
              >
                Try again
              </button>
            </p>
          ) : selected ? (
            <p className={selected.available === 1 ? "last-item" : ""}>
              {selected.available === 1
                ? "Only 1 available!"
                : `${selected.available} available`}
            </p>
          ) : (
            <p>
              {applicable.some((v) => v.available > 0)
                ? "Select an available size to enquire."
                : "This colour is currently out of stock."}
            </p>
          )}
        </div>
        <AddToCart variantId={!checking&&!failed?selected?.id??null:null} available={selected?.available??0} {...(replaceVariant?{replaceVariant}:{})} {...(initialQuantity?{initialQuantity}:{})}/>
        {enquiry ? (
          <a
            href={enquiry}
            target="_blank"
            rel="noopener noreferrer"
            className="store-button enquiry-button"
          >
            <Icon name="chat" />
            Enquire via WhatsApp <Icon name="arrow" />
          </a>
        ) : (
          <button className="store-button enquiry-button" disabled>
            Choose an available colour & size
          </button>
        )}
        <p className="enquiry-note">
          Have a question? Send us your selection on WhatsApp.
          <br />
          An enquiry does not reserve stock or place an order.
        </p>
        <div className="product-footnote">
          <Icon name="bag" />
          <p>
            Prefer to see it in person?
            <br />
            <Link href="/contact">Visit LOHAS in Kadawatha ↗</Link>
          </p>
        </div>
      </section>
    </div>
  );
}
