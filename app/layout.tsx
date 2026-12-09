import type { Metadata, Viewport } from 'next';
import { Inter, Neonderthaw, Pacifico, Space_Grotesk } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const spaceGrotesk = Space_Grotesk({ subsets: ['latin'], variable: '--font-space-grotesk', display: 'swap' });
const pacifico = Pacifico({ subsets: ['latin'], weight: '400', variable: '--font-pacifico', display: 'swap' });
const neonderthaw = Neonderthaw({ subsets: ['latin'], weight: '400', variable: '--font-neonderthaw', display: 'swap' });

const fontVariables = [inter, spaceGrotesk, pacifico, neonderthaw].map((font) => font.variable).join(' ');

export const metadata: Metadata = {
  title: '100 Followers Celebration',
  description: 'Thank you for every like, comment and share. This one is for you.',
};

export const viewport: Viewport = {
  themeColor: '#14121f',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={fontVariables}>
      <body>{children}</body>
    </html>
  );
}
