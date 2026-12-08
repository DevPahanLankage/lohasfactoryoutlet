import type { Metadata } from "next";
import "./globals.css";
import "./storefront.css";
import "./commerce.css";
import "./management.css";

export const metadata: Metadata = {
  title: {
    default: "LOHAS Factory Outlet",
    template: "%s | LOHAS Factory Outlet",
  },
  description: "Clothing and accessories in Kadawatha, Sri Lanka.",
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen text-base antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:bg-white focus:p-4"
        >
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
