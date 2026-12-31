import PlaneThumb from "./PlaneThumb";
import type { BlocusPeriod, Stripes } from "@/lib/war";

export function FlagIcon({ colors, stripes }: { colors: string[]; stripes: Stripes }) {
  return (
    <svg className="flag-icon" width="24" height="16" viewBox="0 0 24 16" aria-hidden="true">
      {colors.map((c, i) => (stripes === "v" ? <rect key={i} x={i * 8} width="8" height="16" fill={c} /> : <rect key={i} y={(i * 16) / 3} width="24" height="5.4" fill={c} />))}
    </svg>
  );
}

const COLS = 48;
/** Your flag on its pole and on a plane, exactly in the order of the colours above. */
export default function FlagPreview({ period, branch }: { period: BlocusPeriod; branch: string }) {
  const { colors, country } = period;
  const stripes = period.stripes ?? "v";
  return (
    <div className="flag-preview">
      <span>Preview</span>
      <svg width="170" height="150" viewBox="0 0 170 150" role="img" aria-label={`Flag of ${country || "your country"}: three ${stripes === "v" ? "vertical stripes, the first colour at the pole" : "horizontal stripes, the first colour on top"}`}>
        <rect x="8" width="6" height="150" fill="#8a8c88" />
        {Array.from({ length: COLS }, (_, i) => {
          const q = i / COLS;
          const y = (8 + Math.sin(q * 5.5) * 5 * q).toFixed(2);
          if (stripes === "v") return <rect key={i} x={14 + i * 3} y={y} width="3.4" height="96" fill={colors[Math.floor((i * 3) / COLS)]} />;
          return colors.map((c, j) => <rect key={`${i}-${j}`} x={14 + i * 3} y={(+y + j * 32).toFixed(2)} width="3.4" height="32.4" fill={c} />);
        })}
      </svg>
      <PlaneThumb close model="m-hercules" seed="flag-preview" war={{ period: "", country, branch, week: 1, colors, stripes }} alt="A plane of your army with the flag on its tail" />
    </div>
  );
}
