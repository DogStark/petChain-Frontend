'use client';

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import './globals.css';

const RTL_LOCALES = ['ar', 'he', 'fa', 'ur'];

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { i18n } = useTranslation();
  const locale = i18n?.language || 'en';
  const isRtl = RTL_LOCALES.includes(locale.split('-')[0]);

  useEffect(() => {
    const dir = isRtl ? 'rtl' : 'ltr';
    document.documentElement.setAttribute('dir', dir);
    document.documentElement.setAttribute('lang', locale);
  }, [isRtl, locale]);

  return (
    <html lang={locale} dir={isRtl ? 'rtl' : 'ltr'}>
      <body className={isRtl ? 'rtl' : 'ltr'}>{children}</body>
    </html>
  );
}
