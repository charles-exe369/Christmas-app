"use client";

import { useRef, useState } from "react";
import { toPng } from "html-to-image";
import { RecapCard } from "@/components/RecapCard";
import { RecapForm } from "@/components/RecapForm";

export interface RecapData {
  handle: string;
  era: string;
  win: string;
  song: string;
  goal: string;
  photoUrl: string | null;
}

export default function Home() {
  const cardRef = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<RecapData>({
    handle: "@charles.exe",
    era: "LOCKED IN",
    win: "Built real apps & leveled up my craft.",
    song: "May 10th — Serøtonin",
    goal: "More drops. Bigger rooms.",
    photoUrl: null,
  });

  const handleExport = async () => {
    if (!cardRef.current) return;
    const dataUrl = await toPng(cardRef.current, {
      cacheBust: true,
      pixelRatio: 3, // Crisp 1080x1920 PNG
    });
    const link = document.createElement("a");
    link.download = `2026-recap-${data.handle.replace("@", "")}.png`;
    link.href = dataUrl;
    link.click();
  };

  return (
    <main className="min-h-screen bg-[#050505] text-[#F5F5F5] px-4 py-10">
      <div className="mx-auto max-w-4xl grid gap-10 md:grid-cols-2 items-start">
        <RecapCard ref={cardRef} data={data} />
        <div className="space-y-6">
          <RecapForm data={data} setData={setData} />
          <button
            onClick={handleExport}
            className="w-full py-3.5 bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-mono uppercase tracking-[0.2em] transition"
          >
            Export 9:16 Card
          </button>
        </div>
      </div>
    </main>
  );
}