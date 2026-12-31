import type { Metadata } from "next";
import "./globals.css";
import "./v3.css";
import { currentUser } from "@/lib/auth";
import { getSettings } from "@/lib/data";
import { dayKey, weekStart } from "@/lib/time";
import { warFor, warPeriods } from "@/lib/war";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Airport · study tracker",
  description: "Track your study hours. Every week builds a plane on your airport island.",
  appleWebApp: { capable: true, title: "Airport" },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  const war = user ? warFor(dayKey(weekStart(new Date())), warPeriods(getSettings(user.id))) : null;
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Caveat:wght@600&display=swap" rel="stylesheet" />
      </head>
      <body className={war ? "war" : undefined} data-branch={war?.branch}>
        {children}
      </body>
    </html>
  );
}
