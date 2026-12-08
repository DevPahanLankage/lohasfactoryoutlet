import type { StoreContext } from "@/features/catalogue/contracts";
export const defaultHomeSections: StoreContext["sections"] = [
  {
    key: "new-arrivals",
    title: "New to the edit",
    kind: "product_collection",
    content: { collection: "new-arrivals" },
  },
  {
    key: "featured-products",
    title: "The LOHAS selection",
    kind: "product_collection",
    content: { collection: "featured-products" },
  },
  {
    key: "exclusive-deals",
    title: "Good finds. Better prices.",
    kind: "product_collection",
    content: { collection: "exclusive-deals" },
  },
  {
    key: "featured-brands",
    title: "Labels to make your own",
    kind: "text",
    content: { limit: 10 },
  },
  {
    key: "limited-stock",
    title: "A few, worth finding",
    kind: "product_collection",
    content: { collection: "limited-stock" },
  },
  {
    key: "best-sellers",
    title: "Most loved pieces",
    kind: "product_collection",
    content: { collection: "best-sellers" },
  },
];
