import type { Metadata } from 'next';
import { Albert_Sans, Anek_Bangla } from 'next/font/google';
import './globals.css';
import { AuthGate } from '@/components/AuthGate';
import { Footer } from '@/components/Footer';
import { HealthBanner } from '@/components/HealthBanner';
import { Nav } from '@/components/Nav';

/**
 * Albert Sans sets the voice: large headlines in its light weight, plain text
 * weights below. Anek Bangla sits behind it for Bangla answers and the taka
 * sign, which Albert Sans does not have. Both are self-hosted by next/font, so
 * there is no layout shift and no request to Google at runtime.
 */
const latin = Albert_Sans({ subsets: ['latin'], variable: '--font-latin', display: 'swap' });
const bangla = Anek_Bangla({ subsets: ['bengali'], variable: '--font-bangla', display: 'swap' });

export const metadata: Metadata = {
  title: 'MedIndex — medicine directory with an AI assistant',
  description:
    'Search brands, generics, dosing and prices across a verified catalog, and ask an assistant that shows its sources.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${latin.variable} ${bangla.variable}`}>
      <body className="font-sans">
        <div className="flex min-h-screen flex-col">
          <Nav />
          <HealthBanner />

          <main className="flex-1"><AuthGate>{children}</AuthGate></main>

          <Footer />
        </div>
      </body>
    </html>
  );
}
