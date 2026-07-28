// Small outline icons, hand-drawn to roughly match the weight/style
// of the Ionicons outline set the mobile app uses everywhere — kept
// as plain inline SVG rather than pulling in an icon library for
// three glyphs. No emoji, matching the rest of the product.
type IconProps = { size?: number; color?: string; className?: string };

export function ClockIcon({ size = 16, color = "currentColor", className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <circle cx="12" cy="12" r="9" stroke={color} strokeWidth="1.8" />
      <path d="M12 7v5l3.5 2" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function LocationIcon({ size = 16, color = "currentColor", className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <path
        d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21Z"
        stroke={color}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="9.5" r="2.4" stroke={color} strokeWidth="1.8" />
    </svg>
  );
}

export function PeopleIcon({ size = 16, color = "currentColor", className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <circle cx="9" cy="8.5" r="3" stroke={color} strokeWidth="1.8" />
      <path d="M3.5 20c0-3.3 2.5-5.5 5.5-5.5s5.5 2.2 5.5 5.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
      <path
        d="M15.5 6.2c1.5.3 2.7 1.6 2.7 3.3 0 1.4-.8 2.6-2 3.1M17.5 14.7c2 .5 3.5 2.3 3.5 4.3"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function TicketIcon({ size = 32, color = "currentColor", className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}>
      <path
        d="M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v1.2a1.8 1.8 0 0 0 0 3.6V15a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1.2a1.8 1.8 0 0 0 0-3.6V9Z"
        stroke={color}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M9 7.5v9" stroke={color} strokeWidth="1.8" strokeDasharray="1.6 2.2" strokeLinecap="round" />
    </svg>
  );
}
