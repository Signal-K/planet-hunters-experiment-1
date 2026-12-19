import { GAME_SCREENS } from '@/lib/game-screens'
import type { Metadata, Viewport } from 'next'
import Script from 'next/script'
import { PRODUCT_DESCRIPTION, PRODUCT_NAME } from '@/lib/brand'
import './globals.css'
import './loop-screens.css'
import './base-scene.css'
import './instrument.css'
import splashLinks from '@/lib/splash-links.json'
import { DevFollow } from '@/components/dev/DevFollow'

const SITE_URL = 'https://playlandnam.space'
const OG_IMAGE = { url: '/og-image.png', width: 1200, height: 630, alt: PRODUCT_NAME }

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: PRODUCT_NAME,
  description: PRODUCT_DESCRIPTION,
  openGraph: {
    type: 'website',
    siteName: PRODUCT_NAME,
    title: PRODUCT_NAME,
    description: PRODUCT_DESCRIPTION,
    url: SITE_URL,
    images: [OG_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    title: PRODUCT_NAME,
    description: PRODUCT_DESCRIPTION,
    images: [OG_IMAGE.url],
  },
  manifest: '/manifest.webmanifest',
  // SSL-322: iOS only honours installed-app chrome via these apple- tags.
  // iOS cannot hide the status bar for a Home Screen web app. black-translucent
  // makes it report env(safe-area-inset-top), so the body padding keeps every
  // screen below the clock and the strip in globals.css sits behind it.
  appleWebApp: { capable: true, title: PRODUCT_NAME, statusBarStyle: 'black-translucent', startupImage: splashLinks },
  icons: {
    icon: [{ url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }, { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
    apple: [
      { url: '/icons/apple-touch-icon-120.png', sizes: '120x120' },
      { url: '/icons/apple-touch-icon-152.png', sizes: '152x152' },
      { url: '/icons/apple-touch-icon-167.png', sizes: '167x167' },
      { url: '/icons/apple-touch-icon.png', sizes: '180x180' },
    ],
  },
  formatDetection: { telephone: false },
}

// viewport-fit=cover exposes env(safe-area-inset-*) on notched iPhones; the
// body pads itself with those insets (globals.css).
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#030912',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head />
      <body suppressHydrationWarning>
        {children}
        {process.env.NODE_ENV === 'development' ? <DevFollow /> : null}
        <Script id="pwa-standalone" strategy="afterInteractive">{`
          // body[data-pwa="standalone"] drives the installed-app layout rules.
          // iOS reports installs via navigator.standalone, others via display-mode.
          if (window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: fullscreen)').matches) {
            document.body.setAttribute('data-pwa', 'standalone')
          }
        `}</Script>
        {process.env.NODE_ENV === 'production' ? (
          <Script id="sw-register" strategy="afterInteractive">{`
            if ('serviceWorker' in navigator) {
              navigator.serviceWorker
                .register('/sw.js', { updateViaCache: 'none' })
                .then(registration => registration.update())
                // SSL-729: warm every game screen's shell so none of them needs the network later.
                .then(() => navigator.serviceWorker.ready)
                .then(registration => registration.active && registration.active.postMessage({ type: 'CACHE_SCREENS', paths: ${JSON.stringify(GAME_SCREENS.map(screen => `/game/${screen}`))} }))
                .catch(() => {})
            }
          `}</Script>
        ) : (
          <Script id="sw-dev-cleanup" strategy="beforeInteractive">{`
            // make up and next dev are development mode. They unregister the
            // worker and delete Landnam caches, so they cannot prove the
            // offline PWA. Production (next start on a secure origin) registers
            // /sw.js. Acceptance: load /game online in landscape (844x390 or
            // 926x428) until the worker controls the page, disable the network,
            // reload, and play a local action; restore the network and confirm
            // the saved state reaches the backend without another mutation.
            // A service worker installed by a prior production/PWA run keeps
            // controlling localhost even after Next switches back to dev.
            // That made branch UI work appear unchanged because the browser
            // continued serving an old cached game shell. Dev never needs the
            // offline shell, so remove both the worker and Landnam caches.
            if ('serviceWorker' in navigator) {
              navigator.serviceWorker.getRegistrations()
                .then(registrations => Promise.all(registrations.map(registration => registration.unregister())))
            }
            if ('caches' in window) {
              caches.keys()
                .then(keys => Promise.all(keys.filter(key => key.startsWith('landnam-shell-')).map(key => caches.delete(key))))
            }
          `}</Script>
        )}
      </body>
    </html>
  )
}
