import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MirrorBoard AI — Man vs. Himself Chess Companion",
  description:
    "A Man vs. Himself AI chess studio inspired by Bobby Fischer, Magnus Carlsen, and Hikaru Nakamura—replacing engine perfection and burnout with creative joy and mental clarity.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased selection:bg-[#1f6e54]/20 selection:text-[#1f1d1a]">
        {children}
      </body>
    </html>
  );
}
