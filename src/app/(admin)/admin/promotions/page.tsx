import { PageHeading } from "@/features/admin/components/primitives";
import { StoreManager } from "@/features/store/components/store-manager";
export default function Page() {
  return (
    <>
      <PageHeading
        title="Promotions"
        description="Manage existing checkout promotion rules and customer offer copy."
      />
      <StoreManager kind="promotions" />
    </>
  );
}
