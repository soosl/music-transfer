export function Wave() {
  return (
    <svg
      className="wave"
      viewBox="0 0 600 230"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {Array.from({ length: 45 }, (_, i) => {
        const pts = Array.from({ length: 121 }, (_, j) => {
          const x = j * 5,
            t = i / 44,
            h =
              Math.sin(j / 11 + t * 4) * Math.sin(j / 34) * 62 +
              Math.cos(j / 23 + t * 2) * 28;
          return x + "," + (117 + h + (t - 0.5) * 70);
        });
        return (
          <polyline
            key={i}
            points={pts.join(" ")}
            stroke={i < 19 ? "#e4bdff" : "#ffb2db"}
            strokeOpacity={0.25 + i / 110}
            strokeWidth=".9"
            fill="none"
          />
        );
      })}
    </svg>
  );
}
