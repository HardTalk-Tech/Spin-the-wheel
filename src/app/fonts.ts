import { Luckiest_Guy, Montserrat } from "next/font/google";

// next/font downloads these at build time and serves them locally, so the app works offline.
export const labelFont = Montserrat({
  weight: ["800", "900"],
  subsets: ["latin"],
  variable: "--font-montserrat",
  display: "block",
});

export const titleFont = Luckiest_Guy({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-luckiest",
  display: "block",
});
