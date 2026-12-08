"use client";
import Image from "next/image";
import { useState } from "react";

export function MediaImage({
  id,
  alt,
  kind = "product",
  large = false,
  priority = false,
}: {
  id: string;
  alt: string;
  kind?: "product" | "banner";
  large?: boolean;
  priority?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (failed)
    return (
      <span
        className="media-placeholder"
        role="img"
        aria-label={`${alt} — image unavailable`}
      >
        Image unavailable
      </span>
    );
  return (
    <Image
      fill
      unoptimized
      src={`/media/${kind}/${id}?w=${large ? 960 : 640}`}
      alt={alt}
      sizes={
        large
          ? "(max-width: 800px) 100vw, 55vw"
          : "(max-width: 600px) 50vw, 25vw"
      }
      loading={priority ? "eager" : "lazy"}
      onError={() => setFailed(true)}
      className="catalogue-image"
    />
  );
}
