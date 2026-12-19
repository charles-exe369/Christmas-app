import { NextResponse } from "next/server";

const MODEL = "gemini-3.5-flash-lite";

async function callGemini(parts: unknown[], responseSchema: Record<string, unknown>) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is missing in .env.local");
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema,
      },
    }),
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const errMsg = data?.error?.message || JSON.stringify(data);
    throw new Error(`HTTP ${res.status}: ${errMsg}`);
  }

  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error("Empty response from Gemini API");
  }

  return JSON.parse(text);
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { mode, images, shots } = body;

    if (!images || !Array.isArray(images) || images.length === 0) {
      return NextResponse.json(
        { error: "No images provided" },
        { status: 400 }
      );
    }

    // MODE 1: Generate custom palette, lighting note & shot list from 1 outfit photo
    if (mode === "generate") {
      const parts = [
        {
          inlineData: {
            mimeType: images[0].mimeType || "image/jpeg",
            data: images[0].base64,
          },
        },
        {
          text: `
You are an editorial fashion photographer and creative director.
Analyze this outfit photo and design a concise, minimal shoot sheet.
Return:
- title: 2-4 words capturing the outfit vibe (e.g., "Crimson & Obsidian")
- lighting: 1 crisp sentence on the best lighting/exposure for these fabrics and colors.
- palette: exactly 4 dominant hex colors from the outfit with 1-word names.
- shots: exactly 6 specific, high-impact shots tailored to this exact outfit's silhouette, fabrics, and accessories.
          `.trim(),
        },
      ];

      const schema = {
        type: "OBJECT",
        properties: {
          title: { type: "STRING" },
          lighting: { type: "STRING" },
          palette: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                name: { type: "STRING" },
                hex: { type: "STRING" },
              },
              required: ["name", "hex"],
            },
          },
          shots: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                id: { type: "STRING" },
                label: { type: "STRING" },
                angle: { type: "STRING" },
              },
              required: ["id", "label", "angle"],
            },
          },
        },
        required: ["title", "lighting", "palette", "shots"],
      };

      const result = await callGemini(parts, schema);
      return NextResponse.json(result);
    }

    // MODE 2: Batch-match multiple raw shoot photos against existing shot list
    if (mode === "match") {
      const shotSummary = shots
        .map(
          (s: { id: string; label: string; angle: string }) =>
            `- ID: "${s.id}" | Label: "${s.label}" | Angle: "${s.angle}"`
        )
        .join("\n");

      const parts = [
        ...images.map((img: { base64: string; mimeType?: string }) => ({
          inlineData: {
            mimeType: img.mimeType || "image/jpeg",
            data: img.base64,
          },
        })),
        {
          text: `
You are matching raw photoshoot images (indexed 0 to ${images.length - 1} in the exact order provided) against this shot list:
${shotSummary}

For each photo that clearly matches a shot item, return its imageIndex, matched shotId, and a super short 3-6 word editorial note.
If a photo doesn't match any shot cleanly, skip it.
Do not assign the same shotId twice—pick the strongest photo for each shot.
          `.trim(),
        },
      ];

      const schema = {
        type: "OBJECT",
        properties: {
          matches: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                imageIndex: { type: "INTEGER" },
                shotId: { type: "STRING" },
                note: { type: "STRING" },
              },
              required: ["imageIndex", "shotId", "note"],
            },
          },
        },
        required: ["matches"],
      };

      const result = await callGemini(parts, schema);
      return NextResponse.json(result);
    }

    return NextResponse.json({ error: "Invalid mode" }, { status: 400 });
  } catch (err: unknown) {
    console.error("Shoot AI FULL error:", err);
    const message =
      err instanceof Error ? err.message : JSON.stringify(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
