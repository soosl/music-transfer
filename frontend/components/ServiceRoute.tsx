import { ArrowRight } from "lucide-react";
export function Brand({ yt = false }) {
  return (
    <span className={yt ? "logo yt" : "logo ya"}>
      {yt ? (
        <i />
      ) : (
        <svg viewBox="0 0 40 40">
          {Array.from({ length: 13 }, (_, i) => (
            <path
              key={i}
              transform={"rotate(" + i * 27.69 + " 20 20)"}
              d={"M20 21 L18 " + (i % 3 ? 4 : 1) + " L22 13 Z"}
            />
          ))}
        </svg>
      )}
    </span>
  );
}
export function Route() {
  return (
    <div className="route">
      <Brand />
      Яндекс Музыка <ArrowRight size={17} />
      <Brand yt />
      YouTube Music
    </div>
  );
}
