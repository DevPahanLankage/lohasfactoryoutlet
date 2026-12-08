import { days } from "@/features/store/contracts";
import { getStoreContext } from "@/features/catalogue/server/queries";
import { whatsappNumber } from "@/features/catalogue/model";
export const metadata = { title: "Visit & contact" };
export default async function Page() {
  const { settings: s } = await getStoreContext(),
    phone = whatsappNumber(s.phone),
    whatsapp = whatsappNumber(s.whatsapp_phone || s.phone);
  return (
    <section className="store-container store-page contact-page">
      <p className="store-eyebrow">A conversation, a closer look</p>
      <h1>{s.contact_title || "Come say hello."}</h1>
      <p className="store-copy">
        {s.contact_body ||
          "Find a piece online. Discover it in person. We would love to help."}
      </p>
      <div className="contact-grid">
        <div>
          <span className="contact-number">01 / VISIT</span>
          <h2>{s.business_name}</h2>
          <address>{s.address}</address>
          <a
            className="store-text-link"
            target="_blank"
            rel="noopener noreferrer"
            href={
              s.maps_url ||
              `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${s.business_name} ${s.address}`)}`
            }
          >
            Get directions ↗
          </a>
        </div>
        <div>
          <span className="contact-number">02 / TALK</span>
          <h2>A little help choosing?</h2>
          <a href={`tel:+${phone ?? s.phone.replace(/\D/g, "")}`}>{s.phone}</a>
          {s.email && <a href={`mailto:${s.email}`}>{s.email}</a>}
          {whatsapp && (
            <a
              className="store-text-link"
              href={`https://wa.me/${whatsapp}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Chat on WhatsApp ↗
            </a>
          )}
        </div>
      </div>
      <div className="contact-grid">
        <section>
          <h2>Opening hours</h2>
          <dl className="opening-hours">
            {days.map((day) => {
              const h = s.opening_hours[day];
              return (
                <div key={day}>
                  <dt className="capitalize">{day}</dt>
                  <dd>
                    {!h || h.state === "unknown"
                      ? "Contact us to confirm"
                      : h.state === "closed"
                        ? "Closed"
                        : `${h.opens}–${h.closes}`}
                  </dd>
                </div>
              );
            })}
          </dl>
          <p>Times are local to Sri Lanka.</p>
        </section>
        <section>
          <h2>Stay in touch</h2>
          {s.instagram_url && (
            <p>
              <a
                href={s.instagram_url}
                target="_blank"
                rel="noopener noreferrer"
              >
                Instagram
              </a>
            </p>
          )}
          {s.facebook_url && (
            <p>
              <a
                href={s.facebook_url}
                target="_blank"
                rel="noopener noreferrer"
              >
                Facebook
              </a>
            </p>
          )}
          {!s.instagram_url && !s.facebook_url && (
            <p>Use the contact details above to reach the store.</p>
          )}
        </section>
      </div>
    </section>
  );
}
