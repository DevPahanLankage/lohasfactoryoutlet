import { PageHeading } from "@/features/admin/components/primitives";
import { StoreManager } from "@/features/store/components/store-manager";
export default function Page() {
  return (
    <>
      <PageHeading
        title="Promotional banners"
        description="Manage private images, links, schedules and display order."
      />
      <StoreManager kind="banners" />
    </>
  );
}
