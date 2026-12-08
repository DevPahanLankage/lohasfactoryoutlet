import Link from "next/link";
import { getStoreContext } from "@/features/catalogue/server/queries";
import { StoreHeader } from "@/features/catalogue/components/store-header";
import { Icon } from "@/features/catalogue/components/icons";
import { whatsappNumber } from "@/features/catalogue/model";

export async function PublicShell({ children }: { children: React.ReactNode }) {
  // The brief's verified details also keep contact/sign-in usable during an outage.
  const context = await getStoreContext().catch(() => null);
  const settings = context?.settings ?? {
    business_name: "LOHAS Factory Outlet",
    address: "19/B/1 Ranmuthugala Rd, Kadawatha 11850, Sri Lanka",
    phone: "070 158 1227",
    email: null,
  };
  const whatsapp = whatsappNumber(
    "whatsapp_phone" in settings
      ? settings.whatsapp_phone || settings.phone
      : settings.phone,
  );
  return (
    <div className="storefront">
      <StoreHeader categories={context?.categories ?? []} />
      <main id="main">{children}</main>
      <footer className="store-footer">
        <div className="store-container footer-grid">
          <div>
            <Link href="/" className="store-wordmark">
              <span>LOHAS.</span>
              <small>FACTORY OUTLET</small>
            </Link>
            <p className="footer-note">
              Find your everyday favourites.
              <br />
              Make them your own.
            </p>
          </div>
          <div>
            <h2>Explore</h2>
            <Link href="/shop">Shop all pieces</Link>
            <Link href="/brands">Discover brands</Link>
            <Link href="/about">Our story</Link>
            <Link href="/contact">Visit & contact</Link>
            <Link href="/offers">Current offers</Link>
            <Link href="/account">Your account</Link>
            <Link href="/orders/access">Track a guest order</Link>
          </div>
          <div>
            <h2>Find us</h2>
            <address>
              {settings.business_name}
              <br />
              {settings.address}
            </address>
            <a
              href={`tel:+${whatsappNumber(settings.phone) ?? settings.phone.replace(/\D/g, "")}`}
            >
              {settings.phone}
            </a>
            {settings.email && (
              <a href={`mailto:${settings.email}`}>{settings.email}</a>
            )}
            {whatsapp && (
              <a
                href={`https://wa.me/${whatsapp}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                WhatsApp <span aria-hidden="true">↗</span>
              </a>
            )}
            {"instagram_url" in settings && settings.instagram_url && (
              <a
                href={settings.instagram_url}
                target="_blank"
                rel="noopener noreferrer"
              >
                Instagram
              </a>
            )}
            {"facebook_url" in settings && settings.facebook_url && (
              <a
                href={settings.facebook_url}
                target="_blank"
                rel="noopener noreferrer"
              >
                Facebook
              </a>
            )}
          </div>
        </div>
        <div className="store-container footer-bottom">
          <span>
            © {new Date().getFullYear()} {settings.business_name}
          </span>
          <span>Sri Lanka · LKR</span>
        </div>
      </footer>
      {whatsapp && (
        <a
          className="whatsapp-float"
          href={`https://wa.me/${whatsapp}`}
          aria-label="Contact LOHAS on WhatsApp"
          target="_blank"
          rel="noopener noreferrer"
        >
          <Icon name="chat" />
        </a>
      )}
    </div>
  );
}
