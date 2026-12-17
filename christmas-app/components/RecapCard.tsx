"use client";

import { forwardRef } from "react";
import type { RecapData } from "@/app/page";

interface RecapCardProps {
  data: RecapData;
}

export const RecapCard = forwardRef<HTMLDivElement, RecapCardProps>(
  ({ data }, ref) => {
    const cleanHandle = data.handle.trim() || "@charles.exe";
    const formattedHandle = cleanHandle.startsWith("@")
      ? cleanHandle
      : `@${cleanHandle}`;

    return (
      <div className="flex justify-center">
        <div
          ref={ref}
          className="relative flex h-[640px] w-[360px] flex-col justify-between overflow-hidden border border-white/10 bg-[#0A0A0A] p-6 text-[#F5F5F5] select-none"
        >
          {/* Optional background photo if uploaded */}
          {data.photoUrl && (
            <div className="pointer-events-none absolute inset-0 z-0">
              <img
                src={data.photoUrl}
                alt="Shoot highlight"
                className="h-full w-full object-cover opacity-25 grayscale contrast-125"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-[#0A0A0A]/85 via-[#0A0A0A]/65 to-[#0A0A0A]" />
            </div>
          )}

          {/* Subtle editorial glow */}
          <div className="pointer-events-none absolute -top-24 right-0 z-0 h-56 w-56 rounded-full bg-[#B91C1C]/20 blur-3xl" />

          {/* Top Bar */}
          <div className="relative z-10">
            <div className="mb-3 h-[2px] w-full bg-[#B91C1C]" />
            <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.22em] text-neutral-400 uppercase">
              <span>ARCHIVE // 2026</span>
              <span className="text-[#EF4444]">ISSUE 12</span>
            </div>
          </div>

          {/* Center Editorial Block */}
          <div className="relative z-10 my-auto space-y-5 py-3">
            <div>
              <p className="mb-1 font-mono text-[10px] tracking-[0.2em] text-neutral-400 uppercase">
                {formattedHandle}
              </p>
              <h2 className="text-4xl leading-[0.95] font-black tracking-tight text-white uppercase break-words">
                {data.era.trim() || "LOCKED IN"}
              </h2>
            </div>

            {data.photoUrl && (
              <div className="h-32 w-full overflow-hidden border border-white/15 bg-black/60">
                <img
                  src={data.photoUrl}
                  alt="Featured frame"
                  className="h-full w-full object-cover"
                />
              </div>
            )}

            <div className="space-y-3 border-t border-white/10 pt-4">
              <div>
                <p className="font-mono text-[9px] tracking-[0.2em] text-neutral-400 uppercase">
                  01 / BIGGEST WIN
                </p>
                <p className="mt-0.5 text-sm leading-snug font-medium text-neutral-100">
                  {data.win.trim() || "Built real apps & leveled up my craft."}
                </p>
              </div>

              <div>
                <p className="font-mono text-[9px] tracking-[0.2em] text-neutral-400 uppercase">
                  02 / SOUNDTRACK
                </p>
                <p className="mt-0.5 text-sm leading-snug font-medium text-neutral-100">
                  {data.song.trim() || "May 10th — Serøtonin"}
                </p>
              </div>

              <div className="border-l-2 border-[#DC2626] pl-3">
                <p className="font-mono text-[9px] tracking-[0.2em] text-[#EF4444] uppercase">
                  03 / NEXT: 2027
                </p>
                <p className="mt-0.5 text-sm leading-snug font-semibold text-white">
                  {data.goal.trim() || "More drops. Bigger rooms."}
                </p>
              </div>
            </div>
          </div>

          {/* Footer Bar */}
          <div className="relative z-10 flex items-center justify-between border-t border-white/10 pt-3 font-mono text-[9px] tracking-[0.2em] text-neutral-500 uppercase">
            <span>CHARLES.EXE</span>
            <span>DEC 2026</span>
          </div>
        </div>
      </div>
    );
  }
);

RecapCard.displayName = "RecapCard";