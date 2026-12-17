"use client";

import type { ChangeEvent, Dispatch, SetStateAction } from "react";
import type { RecapData } from "@/app/page";

interface RecapFormProps {
  data: RecapData;
  setData: Dispatch<SetStateAction<RecapData>>;
}

export function RecapForm({ data, setData }: RecapFormProps) {
  const updateField =
    (field: keyof Omit<RecapData, "photoUrl">) =>
    (e: ChangeEvent<HTMLInputElement>) => {
      setData((prev) => ({
        ...prev,
        [field]: e.target.value,
      }));
    };

  const handlePhotoChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const previewUrl = URL.createObjectURL(file);
    setData((prev) => ({
      ...prev,
      photoUrl: previewUrl,
    }));
  };

  const handleRemovePhoto = () => {
    setData((prev) => ({
      ...prev,
      photoUrl: null,
    }));
  };

  return (
    <div className="space-y-4 border border-white/10 bg-[#0F0F0F] p-5">
      <div className="flex items-center justify-between border-b border-white/10 pb-3">
        <h1 className="font-mono text-xs tracking-[0.2em] text-white uppercase">
          2026 Recap Inputs
        </h1>
        <span className="font-mono text-[10px] tracking-widest text-[#EF4444] uppercase">
          5 FIELDS
        </span>
      </div>

      <div className="space-y-3">
        <div>
          <label className="mb-1 block font-mono text-[10px] tracking-[0.18em] text-neutral-400 uppercase">
            1. Handle
          </label>
          <input
            type="text"
            value={data.handle}
            onChange={updateField("handle")}
            placeholder="@charles.exe"
            maxLength={24}
            className="w-full border border-white/15 bg-[#0A0A0A] px-3 py-2 text-sm text-white placeholder-neutral-600 focus:border-[#DC2626] focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block font-mono text-[10px] tracking-[0.18em] text-neutral-400 uppercase">
            2. Defining Word / Era
          </label>
          <input
            type="text"
            value={data.era}
            onChange={updateField("era")}
            placeholder="LOCKED IN"
            maxLength={22}
            className="w-full border border-white/15 bg-[#0A0A0A] px-3 py-2 text-sm text-white placeholder-neutral-600 focus:border-[#DC2626] focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block font-mono text-[10px] tracking-[0.18em] text-neutral-400 uppercase">
            3. Biggest Win of 2026
          </label>
          <input
            type="text"
            value={data.win}
            onChange={updateField("win")}
            placeholder="Shipped real web apps & stayed consistent"
            maxLength={65}
            className="w-full border border-white/15 bg-[#0A0A0A] px-3 py-2 text-sm text-white placeholder-neutral-600 focus:border-[#DC2626] focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block font-mono text-[10px] tracking-[0.18em] text-neutral-400 uppercase">
            4. Song on Repeat
          </label>
          <input
            type="text"
            value={data.song}
            onChange={updateField("song")}
            placeholder="May 10th — Serøtonin"
            maxLength={50}
            className="w-full border border-white/15 bg-[#0A0A0A] px-3 py-2 text-sm text-white placeholder-neutral-600 focus:border-[#DC2626] focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block font-mono text-[10px] tracking-[0.18em] text-neutral-400 uppercase">
            5. 2027 North Star
          </label>
          <input
            type="text"
            value={data.goal}
            onChange={updateField("goal")}
            placeholder="More drops. Bigger rooms."
            maxLength={55}
            className="w-full border border-white/15 bg-[#0A0A0A] px-3 py-2 text-sm text-white placeholder-neutral-600 focus:border-[#DC2626] focus:outline-none"
          />
        </div>

        {/* Optional shoot frame attachment */}
        <div className="pt-2">
          <div className="flex items-center justify-between gap-3">
            <label className="cursor-pointer border border-white/20 bg-white/5 px-3 py-2 font-mono text-[10px] tracking-[0.16em] text-neutral-200 uppercase transition hover:border-[#DC2626] hover:text-white">
              Attach Shoot Frame
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
                className="hidden"
              />
            </label>

            {data.photoUrl && (
              <button
                type="button"
                onClick={handleRemovePhoto}
                className="font-mono text-[10px] tracking-[0.15em] text-neutral-400 uppercase hover:text-[#EF4444]"
              >
                Remove Photo
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}