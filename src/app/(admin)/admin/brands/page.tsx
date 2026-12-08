import { getCatalogueData } from "@/features/admin/server/data";
import { TaxonomyManager } from "@/features/admin/components/taxonomy-manager";
import { PageHeading } from "@/features/admin/components/primitives";
export default async function BrandsPage() {
  const data = await getCatalogueData();
  return (
    <>
      <PageHeading
        title="Brands"
        description="Manage the labels stocked by your store. Add only brands that accurately describe your products."
      />
      <TaxonomyManager kind="brands" rows={data.brands} />
    </>
  );
}
