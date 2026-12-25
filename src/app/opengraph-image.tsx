import { ImageResponse } from "next/og";

export const alt = "ProofStep — First-Principles Algorithmic Reasoning Studio";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

const STAGES = [
  "01 Decompose",
  "02 Data Structure",
  "03 Edge Cases",
  "04 Synthesis",
] as const;

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#FAFAF9",
          padding: "48px 56px",
          fontFamily: "sans-serif",
          color: "#111827",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: "100%",
            height: "100%",
            backgroundColor: "#FFFFFF",
            border: "1px solid #E4E4E7",
            borderTop: "6px solid #0F766E",
            borderRadius: "10px",
            padding: "48px 52px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: "36px",
                height: "36px",
                borderRadius: "6px",
                border: "2px solid #0F766E",
                backgroundColor: "#F0FDFA",
                color: "#0F766E",
                fontSize: "18px",
                fontWeight: 700,
              }}
            >
              PS
            </div>
            <span
              style={{
                fontSize: "18px",
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: "#0F766E",
                fontWeight: 600,
              }}
            >
              Algorithmic Mastery Workbench
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
            <div
              style={{
                fontSize: "64px",
                fontWeight: 600,
                letterSpacing: "-0.02em",
                color: "#111827",
                lineHeight: 1.05,
              }}
            >
              ProofStep
            </div>
            <div
              style={{
                fontSize: "30px",
                color: "#4B5563",
                lineHeight: 1.3,
                maxWidth: "920px",
              }}
            >
              First-Principles Algorithmic Reasoning Studio
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "14px",
              flexWrap: "wrap",
            }}
          >
            {STAGES.map((stage, index) => (
              <div
                key={stage}
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "10px 18px",
                  borderRadius: "6px",
                  backgroundColor: index === 0 ? "#F0FDFA" : "#F4F4F2",
                  border:
                    index === 0 ? "1px solid #99F6E4" : "1px solid #D4D4D8",
                  color: index === 0 ? "#0F766E" : "#111827",
                  fontSize: "20px",
                  fontWeight: 500,
                }}
              >
                {stage}
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
