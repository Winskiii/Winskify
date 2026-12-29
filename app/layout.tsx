import type { Metadata } from 'next';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import '@/styles/globals.css';

export const metadata: Metadata = {
  title: 'Winskify',
  description: 'a private console for one spotify account.',
  icons: {
    icon: '/brand/winskify-logo.png',
    shortcut: '/brand/winskify-logo.png',
    apple: '/brand/winskify-logo.png',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="bg-canvas-mist text-ink-black font-te-20 antialiased">
        {children}
      </body>
    </html>
  );
}
