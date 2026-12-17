/*
  Qadam means "step". The mark is a Q whose tail is a rising stair:
  the bowl reads as the letter, the stair as progress.
*/
export function Mark({
  ring = "currentColor",
  stair = "currentColor",
  size = 26,
}: {
  ring?: string;
  stair?: string;
  size?: number;
}) {
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      aria-hidden
      focusable="false"
    >
      <circle
        cx="13"
        cy="13"
        r="9.6"
        fill="none"
        stroke={ring}
        strokeWidth="4.6"
      />
      <path d="M14 30V25.5h5.5V20H25v-5.5h5V30Z" fill={stair} />
    </svg>
  );
}

export function Logo({
  tone = "dark",
  className = "",
}: {
  tone?: "dark" | "light";
  className?: string;
}) {
  const light = tone === "light";
  return (
    <span className={"logo " + className}>
      <Mark
        ring={light ? "#fff" : "var(--color-pine)"}
        stair={light ? "var(--color-lime)" : "var(--color-teal-500)"}
      />
      <span className="wordmark" translate="no">
        Qadam
      </span>
    </span>
  );
}
