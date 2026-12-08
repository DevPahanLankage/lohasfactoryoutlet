export default function Loading() {
  return (
    <div
      className="store-container store-page"
      role="status"
      aria-label="Loading catalogue"
    >
      <div className="store-skeleton skeleton-title" />
      <div className="product-grid">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="store-skeleton skeleton-product" />
        ))}
      </div>
      <span className="sr-only">Loading catalogue…</span>
    </div>
  );
}
