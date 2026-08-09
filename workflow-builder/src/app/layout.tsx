import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FlowForge — AI Agent Workflow Builder",
  description: "Build, manage, and execute AI agent workflows with real-time monitoring, multi-org isolation, and granular permissions.",
  keywords: ["AI", "workflow", "builder", "agent", "automation", "n8n"],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        {children}
      </body>
    </html>
  );
}
