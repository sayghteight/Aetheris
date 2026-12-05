import type { Metadata, Viewport } from 'next'
import { DM_Mono, Manrope } from 'next/font/google'
import './globals.css'

const manrope = Manrope({ subsets: ['latin'], variable: '--font-manrope' })
const dmMono = DM_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-dm-mono' })

export const metadata: Metadata = {
  title: 'Aetheris — un espacio propio para escribir ficción',
  description: 'Una aplicación de escritorio gratuita para escribir ficción, organizar tu universo y exportar tu manuscrito. Hecha por una sola persona, para escritores.',
  applicationName: 'Aetheris',
  openGraph: {
    title: 'Aetheris — un espacio propio para escribir ficción',
    description: 'Escribe novelas, cuentos y mundos enteros. Gratis, sin freemium, para siempre.',
    type: 'website',
  },
  icons: { icon: '/aetheris-mark.png' },
}

export const viewport: Viewport = {
  themeColor: '#10151b',
  colorScheme: 'dark',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="es" className={`${manrope.variable} ${dmMono.variable} bg-background`}><body className="font-sans">{children}</body></html>
}
