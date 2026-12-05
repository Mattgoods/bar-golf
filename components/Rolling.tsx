"use client";

/**
 * A number whose digits roll to their new value. Each digit is a vertical 0-9 strip in a 1.05em window that
 * slides with a CSS transition, so a changed value starts from what was shown, never from zero.
 * Non-digit characters (minus, plus, E, dash) cross-fade instead. The real value is the accessible label;
 * the animated parts are hidden from screen readers. Needs tabular numbers (set in the CSS).
 */
export function RollingNumber({
  value,
  ms = 220,
  className = "",
  label,
}: {
  value: string | number;
  ms?: number;
  className?: string;
  label?: string;
}) {
  const text = String(value);
  const chars = text.split("");
  return (
    <span className={`roll ${className}`} role="img" aria-label={label ?? text} style={{ ["--roll-ms" as string]: `${ms}ms` }}>
      {chars.map((ch, i) => {
        const pos = chars.length - i; // key from the right so adding a digit doesn't restart the others
        if (ch >= "0" && ch <= "9") {
          return (
            <span key={`d${pos}`} className="roll-digit" aria-hidden="true">
              <span className="roll-strip" style={{ ["--d" as string]: ch }}>
                {"0123456789".split("").map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </span>
            </span>
          );
        }
        return (
          <span key={`c${pos}-${ch}`} className="roll-char" aria-hidden="true">
            {ch}
          </span>
        );
      })}
    </span>
  );
}
