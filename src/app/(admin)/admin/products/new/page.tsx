import { getCatalogueData } from "@/features/admin/server/data";
import { ProductEditor } from "@/features/admin/components/product-editor";
import { PageHeading } from "@/features/admin/components/primitives";
export default async function NewProductPage() {
  const data = await getCatalogueData();
  return (
    <>
      <PageHeading
        title="Add product"
        description="Start with a draft. Add the details and variants, then upload its gallery after the first save."
      />
      <ProductEditor product={null} data={data} />
    </>
  );
}
