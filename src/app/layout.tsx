import type { Metadata, Viewport } from "next";
import { labelFont, titleFont } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "HardTalk Christmas Wheel",
  description: "Spin the wheel: shots or soft drinks.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#000000",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${labelFont.variable} ${titleFont.variable}`}>
      <body>{children}</body>
    </html>
  );
}
