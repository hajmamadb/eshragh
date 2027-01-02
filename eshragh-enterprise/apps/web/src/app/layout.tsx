import type { Metadata } from 'next';
import '@fontsource/vazirmatn/400.css';
import '@fontsource/vazirmatn/500.css';
import '@fontsource/vazirmatn/700.css';
import './globals.css';
import { EshraghProvider } from '@/lib/store/eshragh-store';

const basePath = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/+$/, '');

export const metadata: Metadata = {
  title: 'سامانه اشراق — نسخه سازمانی Next.js 15',
  description: 'پلتفرم احراز، ارزیابی و شبکه‌سازی کنشگران رسانه‌ای اشراق',
  icons: { icon: `${basePath}/favicon.ico` },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <body>
        <EshraghProvider>{children}</EshraghProvider>
      </body>
    </html>
  );
}
