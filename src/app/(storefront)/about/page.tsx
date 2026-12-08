import { getStoreContext } from "@/features/catalogue/server/queries";
import Image from "next/image";
import Link from "next/link";
export const metadata = { title: "About LOHAS" };
export default async function Page() {
  const { settings: s } = await getStoreContext();
  return (
    <section className="store-container store-page about-grid">
      <div>
        <p className="store-eyebrow">LOHAS / Kadawatha</p>
        <h1>
          {s.about_title || (
            <>
              Good pieces.
              <br />
              <em>Your own way.</em>
            </>
          )}
        </h1>
        {s.about_body ? (
          <p className="store-copy">{s.about_body}</p>
        ) : (
          <>
            <p>
              Getting dressed should feel like you. Explore clothing and
              accessories at {s.business_name}, online and at our store in
              Kadawatha.
            </p>
            <p>
              Discover a colour, find your fit, and make it part of your
              everyday. If you would like a closer look or a little help
              choosing, we are a message away.
            </p>
          </>
        )}
        <Link href="/shop" className="store-button">
          Explore the catalogue ↗
        </Link>
        <Link href="/contact" className="store-text-link">
          Visit our store ↗
        </Link>
      </div>
      <figure className="about-image">
        <Image
          src="/editorial/wardrobe.jpg"
          fill
          loading="eager"
          sizes="(max-width: 800px) 100vw, 50vw"
          alt="A hand exploring a rail of neutral clothing"
          className="object-cover"
        />
        <figcaption>Editorial inspiration</figcaption>
      </figure>
    </section>
  );
}
