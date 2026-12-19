import type { LucideIcon } from "lucide-react";

/**
 * Every icon in Nook: Lucide, 16px, stroke 1.5, in the color of the text
 * around it. Icons are decorative; controls carry their own labels.
 */
export function Icon({ icon: Glyph, className = "" }: { icon: LucideIcon; className?: string }) {
  return (
    <Glyph
      size={16}
      strokeWidth={1.5}
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${className}`}
    />
  );
}

// The icons Nook uses, re-exported so the vocabulary stays small.
export {
  Activity,
  AppWindow,
  ArrowUpRight,
  Check,
  ChevronRight,
  ChevronsUpDown,
  Copy,
  Database,
  Ellipsis,
  Gauge,
  Globe,
  HardDrive,
  KeyRound,
  LayoutGrid,
  Lock,
  LogOut,
  Menu as MenuIcon,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ScrollText,
  Search,
  Server,
  Settings,
  Sun,
  Ticket,
  TriangleAlert,
  User,
  UserCog,
  Users,
  X,
} from "lucide-react";
export type { LucideIcon } from "lucide-react";
