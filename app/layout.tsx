import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Resort Voice Agent",
  description: "A voice-first resort receptionist and owner dashboard.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en-IN">
      <body>{children}</body>
    </html>
  );
}
