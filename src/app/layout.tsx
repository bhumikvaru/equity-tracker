import type { Metadata } from "next";
import { IBM_Plex_Sans, Lora, PT_Serif } from "next/font/google";
import { Masthead } from "@/components/Masthead";
import "./globals.css";

const display = Lora({ variable: "--font-display", subsets: ["latin"], weight: ["500", "600", "700"] });
const body = PT_Serif({ variable: "--font-body", subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"] });
const ui = IBM_Plex_Sans({ variable: "--font-ui", subsets: ["latin"], weight: ["400", "500", "600", "700"] });

export const metadata: Metadata = {
  title: "The Daily Ledger",
  description: "Your markets, minus the noise.",
};

// Applies the saved theme before first paint to avoid a flash.
const themeScript = `try{var t=localStorage.getItem('ledger-theme');if(t)document.documentElement.dataset.theme=t;}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${ui.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <div className="page">
          <div className="sheet">
            <Masthead />
            {children}
            <footer className="footer">
              The Daily Ledger · Personal edition · Data from Yahoo Finance &amp; Google News, delayed. Signals are
              rule-based and educational, not investment advice.
            </footer>
          </div>
        </div>
      </body>
    </html>
  );
}
