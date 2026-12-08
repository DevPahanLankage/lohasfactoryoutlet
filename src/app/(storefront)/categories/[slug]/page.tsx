import { CataloguePage } from "@/features/catalogue/components/catalogue-page";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <CataloguePage
      raw={await searchParams}
      category={(await params).slug}
      base={`/categories/${(await params).slug}`}
    />
  );
}
