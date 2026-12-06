import type { Metadata } from "next";
import { Lora, Mulish } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { Providers } from "./providers";

// Same type pairing as the marketing site and admin: Mulish body, Lora headings.
const sans = Mulish({ subsets: ["latin"], variable: "--font-sans" });
const heading = Lora({ subsets: ["latin"], variable: "--font-heading" });

export const metadata: Metadata = {
  title: "Cotto | Kitchen dashboard",
  description: "Manage your Cotto storefront.",
  robots: { index: false, follow: false },
  icons: { icon: "/kitchen/cotto-logo.png" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={cn("font-sans", sans.variable, heading.variable)}>
      <body className="antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
