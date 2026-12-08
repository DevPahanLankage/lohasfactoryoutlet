import { CataloguePage } from "@/features/catalogue/components/catalogue-page";
export const metadata = { title: "Shop clothing & accessories" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <CataloguePage raw={await searchParams} />;
}
