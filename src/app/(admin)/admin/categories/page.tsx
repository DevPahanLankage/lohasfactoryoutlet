import { getCatalogueData } from "@/features/admin/server/data";
import { TaxonomyManager } from "@/features/admin/components/taxonomy-manager";
import { PageHeading } from "@/features/admin/components/primitives";
export default async function CategoriesPage() {
  const data = await getCatalogueData();
  return (
    <>
      <PageHeading
        title="Categories"
        description="Build a useful hierarchy for clothing and accessories. Start with parent categories, then add their collections."
      />
      <TaxonomyManager kind="categories" rows={data.categories} />
    </>
  );
}
