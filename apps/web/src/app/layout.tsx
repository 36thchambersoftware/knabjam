import type { Metadata } from "next";
import { Providers } from "./providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Knabjam — collect art, one card at a time",
  description:
    "Discover original art collections, open packs, and build a binder that feels like yours.",
};

export const dynamic = "force-dynamic";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html data-scroll-behavior="smooth" lang="en">
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
