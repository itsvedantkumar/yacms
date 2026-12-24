import {
  ArrowLeft,
  Bed,
  ChartColumn,
  Check,
  ChevronRight,
  Copy,
  Download,
  FlaskConical,
  HeartPulse,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Pencil,
  Phone,
  Pill,
  Plus,
  Printer,
  Search,
  Settings,
  Share2,
  Stethoscope,
  Trash2,
  TriangleAlert,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';

/** Every picture the app uses, by what it stands for. */
export const ICONS = {
  home: LayoutDashboard,
  patients: Users,
  opd: Stethoscope,
  ipd: Bed,
  pharmacy: Pill,
  lab: FlaskConical,
  dues: Wallet,
  reports: ChartColumn,
  settings: Settings,
  search: Search,
  register: UserPlus,
  add: Plus,
  back: ArrowLeft,
  menu: Menu,
  close: X,
  print: Printer,
  download: Download,
  signOut: LogOut,
  key: KeyRound,
  brand: HeartPulse,
  warning: TriangleAlert,
  check: Check,
  phone: Phone,
  share: Share2,
  copy: Copy,
  edit: Pencil,
  remove: Trash2,
  chevron: ChevronRight,
};
export type IconName = keyof typeof ICONS;

/** Always next to words, or in a button with an `aria-label`: it says nothing itself. */
export function Icon({ name, size = 18 }: { name: IconName; size?: 16 | 18 | 20 }) {
  const Drawing = ICONS[name];
  return <Drawing size={size} strokeWidth={1.75} className="shrink-0" />;
}
