import type { PublicImage, PublicProduct } from "./contracts";

export function galleryForColour(images: PublicImage[], colourId: string) {
  const specific = images.filter((i) => i.colour_id === colourId);
  const general = images.filter((i) => i.colour_id === null);
  return specific.length ? [...specific, ...general] : general;
}
export function availableVariant(
  product: PublicProduct,
  colourId: string,
  sizeId: string,
) {
  return (
    product.variants.find(
      (v) =>
        v.colour_id === colourId && v.size_id === sizeId && v.available > 0,
    ) ?? null
  );
}
export function whatsappNumber(phone: string) {
  const digits = phone.replace(/\D/g, "");
  const international = digits.startsWith("0")
    ? `94${digits.slice(1)}`
    : digits;
  return /^\d{8,15}$/.test(international) ? international : null;
}
export function enquiryUrl(input: {
  phone: string;
  name: string;
  colour: string;
  size: string;
  price: string;
  url: string;
}) {
  const phone = whatsappNumber(input.phone);
  if (!phone) return null;
  const text = `Hi! I'd like to enquire about ${input.name}. Colour: ${input.colour}. Size: ${input.size}. Price: ${input.price}. Product: ${input.url}`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}
export function safeLocalPath(value: string | null) {
  return value && /^\/(?![\/\\])[^\\\u0000-\u0020]*$/.test(value)
    ? value
    : null;
}
