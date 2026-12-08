import { PageHeading } from "@/features/admin/components/primitives";
import { StoreManager } from "@/features/store/components/store-manager";
export default function Page() {
  return (
    <>
      <PageHeading
        title="Homepage"
        description="Arrange visible sections, curated products, brands and collections."
      />
      <StoreManager kind="homepage" />
    </>
  );
}
