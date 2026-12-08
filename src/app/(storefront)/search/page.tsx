import { CataloguePage } from "@/features/catalogue/components/catalogue-page";
export const metadata = { title: "Search the catalogue" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <CataloguePage
      raw={await searchParams}
      base="/search"
      title="Find your next favourite"
    />
  );
}
