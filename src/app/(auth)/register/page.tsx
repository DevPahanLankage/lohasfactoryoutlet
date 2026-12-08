import { RegisterForm } from "@/features/auth/components/register-form";
import { safeAuthDestination } from "@/lib/validation/auth";
export const metadata = {
  title: "Create an account",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  return (
    <section className="store-container store-page auth-page">
      <p className="store-eyebrow">A place for your favourites</p>
      <h1>Create an account.</h1>
      <p>Account creation is optional. You can always check out as a guest.</p>
      <RegisterForm
        next={safeAuthDestination(
          typeof query.next === "string" ? query.next : "/checkout",
        )}
      />
    </section>
  );
}
