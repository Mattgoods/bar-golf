import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SPLASH_GATE, SplashController } from "@/components/Splash.tsx";

export const metadata: Metadata = {
  title: "Bar Golf",
  description: "Live scorecard for a night of bar golf",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0e2018",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: SPLASH_GATE }} />
        <div className="bg-glow" aria-hidden="true" />
        <div className="splash" aria-hidden="true">
          <div className="splash-glow" />
          <img className="splash-mascot" src="/golfer.webp" alt="" width={180} height={209} fetchPriority="high" />
          <div className="splash-word">Bar Golf</div>
        </div>
        <SplashController />
        {children}
        {/* iOS Safari only applies :active (press feedback) when a touch listener exists */}
        <script dangerouslySetInnerHTML={{ __html: "document.addEventListener('touchstart',function(){},{passive:true})" }} />
      </body>
    </html>
  );
}
