"use client";

import {
  GLASSES,
  glassGeometry,
  glassPaths,
  stemPath,
  type GlassId,
} from "../lib/glasses";

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70";

function GlassIcon({ id }: { id: GlassId }) {
  const spec = GLASSES.find((g) => g.id === id)!;
  const { rimW, bowlH, stemH, totalH } = glassGeometry(spec, 29, 100, 64);
  const paths = glassPaths(spec, rimW, bowlH, 2);
  return (
    <svg
      viewBox="0 0 48 68"
      className="h-12 w-9"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <g transform={`translate(${(48 - rimW) / 2} ${66 - totalH})`}>
        <path d={paths.outline} />
        {stemH > 0 && <path d={stemPath(spec, rimW, bowlH, stemH)} />}
      </g>
    </svg>
  );
}

export default function GlassPicker({
  value,
  onChange,
}: {
  value: GlassId;
  onChange: (id: GlassId) => void;
}) {
  return (
    <div role="group" aria-label="Type de verre" className="grid grid-cols-3 gap-2">
      {GLASSES.map((g) => (
        <button
          key={g.id}
          type="button"
          aria-pressed={value === g.id}
          onClick={() => onChange(g.id)}
          className={`flex flex-col items-center gap-1 rounded-lg border px-1 py-2 text-xs transition-colors ${focusRing} ${
            value === g.id
              ? "border-white bg-white text-neutral-900"
              : "border-white/25 text-neutral-300"
          }`}
        >
          <GlassIcon id={g.id} />
          {g.label}
        </button>
      ))}
    </div>
  );
}