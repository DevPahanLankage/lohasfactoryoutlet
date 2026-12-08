import { getPublishedProduct } from "@/features/catalogue/server/queries";
export const dynamic = "force-dynamic";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const product = await getPublishedProduct((await params).slug);
    if (!product)
      return Response.json(
        { error: "Product not found." },
        { status: 404, headers },
      );
    return Response.json({ variants: product.variants }, { headers });
  } catch {
    return Response.json(
      { error: "Availability is temporarily unavailable." },
      { status: 503, headers },
    );
  }
}
