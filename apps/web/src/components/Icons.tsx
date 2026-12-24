import type { SVGProps } from "react";

/* Line icons drawn on a 24-unit grid with the same 1.6 stroke, so they sit with the device drawings. */
type P = SVGProps<SVGSVGElement> & { size?: number };

function I({ size = 20, children, ...rest }: P & { children: React.ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>
      {children}
    </svg>
  );
}

export const SearchIcon = (p: P) => (<I {...p}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></I>);
export const CartIcon = (p: P) => (<I {...p}><path d="M3 4h2.2l2.1 11.2a1.6 1.6 0 0 0 1.6 1.3h8.4a1.6 1.6 0 0 0 1.6-1.2L20.6 8H6" /><circle cx="9.5" cy="20" r="1.2" /><circle cx="17" cy="20" r="1.2" /></I>);
export const UserIcon = (p: P) => (<I {...p}><circle cx="12" cy="8.5" r="3.8" /><path d="M4.5 20c1.2-3.6 4-5.4 7.5-5.4s6.3 1.8 7.5 5.4" /></I>);
export const HeartIcon = ({ filled, ...p }: P & { filled?: boolean }) => (<I {...p}><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20Z" fill={filled ? "currentColor" : "none"} /></I>);
export const CompareIcon = (p: P) => (<I {...p}><path d="M8 4v16M16 4v16M4 8h8M12 16h8" /></I>);
export const MenuIcon = (p: P) => (<I {...p}><path d="M4 7h16M4 12h16M4 17h10" /></I>);
export const CloseIcon = (p: P) => (<I {...p}><path d="m6 6 12 12M18 6 6 18" /></I>);
export const ChevronIcon = (p: P) => (<I {...p}><path d="m9 6 6 6-6 6" /></I>);
export const PinIcon = (p: P) => (<I {...p}><path d="M12 21s6.5-6.2 6.5-11.2a6.5 6.5 0 0 0-13 0C5.5 14.8 12 21 12 21Z" /><circle cx="12" cy="9.8" r="2.3" /></I>);
export const PhoneIcon = (p: P) => (<I {...p}><path d="M6.5 3.8h3l1.4 4-2 1.4a11 11 0 0 0 5.9 5.9l1.4-2 4 1.4v3a1.7 1.7 0 0 1-1.9 1.7A16.6 16.6 0 0 1 4.8 5.7a1.7 1.7 0 0 1 1.7-1.9Z" /></I>);
export const WrenchIcon = (p: P) => (<I {...p}><path d="M14.7 6.3a4 4 0 0 0 5 5L13 18a2.1 2.1 0 0 1-3-3l6.7-6.7Z" /><path d="M14.7 6.3 17 4a4 4 0 0 1 3 3l-2.3 2.3" /></I>);
export const TruckIcon = (p: P) => (<I {...p}><path d="M3 6.5h11v9H3zM14 9.5h3.8l3.2 3.4v2.6H14" /><circle cx="7" cy="17.5" r="1.7" /><circle cx="17.5" cy="17.5" r="1.7" /></I>);
export const ShieldIcon = (p: P) => (<I {...p}><path d="M12 3.5 5 6v5.5c0 4.4 3 7.6 7 9 4-1.4 7-4.6 7-9V6l-7-2.5Z" /><path d="m9 12 2.2 2.2L15.5 10" /></I>);
export const ReturnIcon = (p: P) => (<I {...p}><path d="M9 7 5 11l4 4" /><path d="M5 11h9.5a4.5 4.5 0 0 1 0 9H12" /></I>);
export const SunIcon = (p: P) => (<I {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" /></I>);
export const MoonIcon = (p: P) => (<I {...p}><path d="M19.5 14.6A7.8 7.8 0 0 1 9.4 4.5a7.8 7.8 0 1 0 10.1 10.1Z" /></I>);
export const ChatIcon = (p: P) => (<I {...p}><path d="M4.5 5.5h15v10h-8l-4.5 3.5v-3.5H4.5z" /></I>);
export const CheckIcon = (p: P) => (<I {...p}><path d="m5 12.5 4.5 4.5L19 7.5" /></I>);
export const AlertIcon = (p: P) => (<I {...p}><path d="M12 4 2.8 19.5h18.4L12 4Z" /><path d="M12 10v4.2M12 17.2v.1" /></I>);
export const InfoIcon = (p: P) => (<I {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5.5M12 7.8v.1" /></I>);
export const PlusIcon = (p: P) => (<I {...p}><path d="M12 5v14M5 12h14" /></I>);
export const MinusIcon = (p: P) => (<I {...p}><path d="M5 12h14" /></I>);
export const CpuIcon = (p: P) => (<I {...p}><rect x="6.5" y="6.5" width="11" height="11" rx="1.5" /><rect x="9.5" y="9.5" width="5" height="5" /><path d="M9 3.5v3M15 3.5v3M9 17.5v3M15 17.5v3M3.5 9h3M3.5 15h3M17.5 9h3M17.5 15h3" /></I>);
export const StarIcon = ({ filled, ...p }: P & { filled?: boolean }) => (<I {...p}><path d="m12 3.8 2.5 5.1 5.6.8-4 3.9 1 5.6-5.1-2.7-5 2.7.9-5.6-4-3.9 5.6-.8L12 3.8Z" fill={filled ? "currentColor" : "none"} /></I>);
export const FilterIcon = (p: P) => (<I {...p}><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></I>);
export const BoxIcon = (p: P) => (<I {...p}><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" /><path d="m4 7.5 8 4.5 8-4.5M12 12v9" /></I>);
