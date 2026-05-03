import type { Metadata } from "next";

import "@/app/globals.css";

export const metadata: Metadata = {
  title: "Pokemonitors",
  description: "Pokemon card demand and restock alerts",
  icons: {
    icon: "/logo-mark.svg"
  }
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
