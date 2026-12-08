import Link from "next/link";
import { getCatalogueData } from "@/features/admin/server/data";
import { TaxonomyManager } from "@/features/admin/components/taxonomy-manager";
import { PageHeading } from "@/features/admin/components/primitives";
export default async function SizesPage() {
  const data = await getCatalogueData();
  return (
    <>
      <PageHeading
        title="Sizes"
        description="Maintain the shared size vocabulary used by colour-size variants."
        action={
          <Link
            href="/admin/inventory"
            className="admin-button admin-secondary"
          >
            Back to inventory
          </Link>
        }
      />
      <TaxonomyManager kind="sizes" rows={data.sizes} />
    </>
  );
}
