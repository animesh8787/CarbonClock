import { forwardRef } from "react";

/**
 * India-specific line icons drawn on the same 24px grid, stroke and rounded
 * joins as the lucide set, so they sit beside it without looking foreign.
 * Lucide has no auto-rickshaw, e-rickshaw, LPG cylinder, Indian metro, thali
 * or pressure cooker - before this, the auto and e-rickshaw shared a taxi
 * icon and LPG showed a petrol pump.
 */
const make = (name, children) => {
  const C = forwardRef(({ size = 24, strokeWidth = 2, color = "currentColor", className = "", ...rest }, ref) => (
    <svg ref={ref} xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round"
      className={`cc-india-icon cc-india-icon--${name} ${className}`.trim()} {...rest}>
      {children}
    </svg>
  ));
  C.displayName = name;
  return C;
};

export const AutoRickshaw = make("auto-rickshaw", <>
  <path d="M3 15V8.2A3.2 3.2 0 0 1 6.2 5h10.3l3.5 6.2V15" />
  <path d="M10 15V9h4.2" /><path d="M16 9h2.2" />
  <path d="M3 15h.6M8.4 15h7.2M20 15h.6" />
  <circle cx="6" cy="16.5" r="2.2" /><circle cx="18" cy="16.5" r="2.2" />
</>);

export const ERickshaw = make("e-rickshaw", <>
  <path d="M3.5 6h13.5l2.5 2.5" />
  <path d="M5 6v7M15.5 6v7" />
  <path d="M6 10.5h6" />
  <path d="M3 13h14.5l2.5-3h1.5" />
  <path d="M10.6 7.2 9.4 9.3h2.2L10.4 11.4" />
  <circle cx="6.5" cy="16.5" r="2.2" /><circle cx="17" cy="16.5" r="2.2" />
</>);

export const LpgCylinder = make("lpg-cylinder", <>
  <path d="M10 2.5h4M12 2.5v2" />
  <path d="M9.4 4.5h5.2l.6 2.6H8.8z" />
  <path d="M7 10.6C7 8.6 9.2 7.1 12 7.1s5 1.5 5 3.5V19a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z" />
  <path d="M7 14.2h10" />
</>);

export const Metro = make("metro", <>
  <path d="M10 1.8h4" /><path d="M12 1.8V3" />
  <path d="M6.5 3h11A2.5 2.5 0 0 1 20 5.5V15a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V5.5A2.5 2.5 0 0 1 6.5 3z" />
  <path d="M6.5 6.5h11v4.5h-11z" />
  <path d="M8 14.6h.01M16 14.6h.01" strokeWidth="2.6" />
  <path d="M8.5 18 6.8 21.5M15.5 18l1.7 3.5M5.5 21.5h13" />
</>);

export const Thali = make("thali", <>
  <circle cx="12" cy="12" r="9.2" />
  <circle cx="8.4" cy="9.1" r="2.3" />
  <circle cx="15.6" cy="9.1" r="2.3" />
  <circle cx="15.4" cy="15.3" r="2.3" />
  <path d="M6.2 13.6a3.4 3.4 0 0 0 5 3.3" />
</>);

export const PressureCooker = make("pressure-cooker", <>
  <path d="M12 7.6V5.2" /><circle cx="12" cy="4" r="1.2" />
  <path d="M5 11.2c0-2.1 3.1-3.6 7-3.6s7 1.5 7 3.6" />
  <path d="M18.6 9.4 22.5 8" />
  <path d="M4 11.2h16v5.6A3.2 3.2 0 0 1 16.8 20H7.2A3.2 3.2 0 0 1 4 16.8z" />
  <path d="M1.8 13.2H4" />
</>);
