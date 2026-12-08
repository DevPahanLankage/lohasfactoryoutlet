import { notFound } from "next/navigation";
import { z } from "zod";
import { getCatalogueData } from "@/features/admin/server/data";
import { ProductEditor } from "@/features/admin/components/product-editor";
import { ImageManager } from "@/features/admin/components/image-manager";
import {
  PageHeading,
  StatusBadge,
} from "@/features/admin/components/primitives";
export default async function EditProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const data = await getCatalogueData({ productId: id }),
    product = data.products[0];
  if (!product) notFound();
  const { saved } = await searchParams;
  return (
    <>
      <PageHeading
        title={product.name}
        description="Edit product information, availability and colour-specific photography."
        action={<StatusBadge status={product.status} />}
      />
      {saved && (
        <p
          role="status"
          className="mb-5 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          Product saved.
        </p>
      )}
      <ProductEditor
        key={`${id}:${product.revision}`}
        product={product}
        data={data}
      />
      <ImageManager
        productId={id}
        productName={product.name}
        images={data.images}
        colours={data.colours}
      />
    </>
  );
}
