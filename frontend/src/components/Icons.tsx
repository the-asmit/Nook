import type { SVGProps } from "react";

// A handful of 16 px stroke icons, drawn inline so no icon library or
// font is needed. They are decorative: controls carry their own labels.
function Icon({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

export const ChevronDown = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M4 6l4 4 4-4" />
  </Icon>
);

export const ExternalLink = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M9 3h4v4M13 3L7.5 8.5M12 9.5V13H3V4h3.5" />
  </Icon>
);

export const Copy = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
    <path d="M10.5 3.5v-.5A1.5 1.5 0 009 1.5H4A1.5 1.5 0 002.5 3v5A1.5 1.5 0 004 9.5h.5" />
  </Icon>
);

export const Check = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M3 8.5l3 3 7-7" />
  </Icon>
);

export const Lock = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <rect x="3" y="7" width="10" height="7" rx="1.5" />
    <path d="M5.5 7V5a2.5 2.5 0 015 0v2" />
  </Icon>
);

export const Plus = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M8 3v10M3 8h10" />
  </Icon>
);

export const Close = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M4 4l8 8M12 4l-8 8" />
  </Icon>
);

export const Alert = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}>
    <path d="M8 2l6.5 11.5h-13L8 2z" />
    <path d="M8 6.5v3M8 11.5v.01" />
  </Icon>
);

export const Logo = (p: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false" {...p}>
    <rect width="24" height="24" rx="6" fill="currentColor" />
    <path
      d="M7 17V8.5L12 6l5 2.5V17"
      fill="none"
      className="stroke-canvas"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <path d="M10 17v-4h4v4" fill="none" className="stroke-canvas" strokeWidth="2" strokeLinejoin="round" />
  </svg>
);
