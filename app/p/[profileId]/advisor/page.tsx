import type { Metadata } from "next";
import { ChatView } from "@/components/advisor/chat-view";

export const metadata: Metadata = { title: "AI chat" };

export default function Page() {
  return <ChatView />;
}
