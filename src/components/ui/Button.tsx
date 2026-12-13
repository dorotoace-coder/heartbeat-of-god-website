import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

type Variant = "zoom" | "gold" | "light" | "dark" | "ghost-light" | "ghost-dark";
type Size = "md" | "lg";

const base =
  "inline-flex min-h-11 cursor-pointer select-none items-center justify-center gap-2 rounded-full font-semibold tracking-wide whitespace-nowrap transition-[background-color,border-color,color,box-shadow,transform] duration-200 ease-out hover:-translate-y-px active:translate-y-0 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold disabled:cursor-wait disabled:opacity-70 disabled:hover:translate-y-0 aria-busy:cursor-wait motion-reduce:transform-none motion-reduce:transition-colors";

const variants: Record<Variant, string> = {
  zoom: "bg-[#0b5cff] text-white hover:bg-[#0848cc] shadow-lg shadow-blue-950/30 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white",
  gold: "bg-gold text-ink hover:bg-gold-soft shadow-sm shadow-gold/30 hover:shadow-md hover:shadow-gold/30",
  light: "bg-white text-ink hover:bg-ivory",
  dark: "bg-plum text-white hover:bg-plum-soft shadow-sm shadow-plum/25 hover:shadow-md hover:shadow-plum/25",
  "ghost-light": "border border-white/25 text-white hover:bg-white/10 hover:border-white/40",
  "ghost-dark": "border border-text/20 text-text hover:bg-text/5 hover:border-text/40",
};

const sizes: Record<Size, string> = {
  md: "px-5 py-2.5 text-sm",
  lg: "min-h-12 px-7 py-3.5 text-[0.95rem]",
};

export function buttonClass(variant: Variant = "gold", size: Size = "lg", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}

type CommonProps = { variant?: Variant; size?: Size; className?: string; children: ReactNode };

/** Internal link styled as a button. */
export function ButtonLink({ href, variant, size, className, children, ...rest }: CommonProps & ComponentProps<typeof Link>) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)} {...rest}>
      {children}
    </Link>
  );
}

/** External link styled as a button — always opens safely in a new tab. */
export function ExternalButton({ href, variant, size, className, children, ...rest }: CommonProps & ComponentProps<"a">) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={buttonClass(variant, size, className)} {...rest}>
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

export function Button({ variant, size, className, children, ...rest }: CommonProps & ComponentProps<"button">) {
  return (
    <button className={buttonClass(variant, size, className)} {...rest}>
      {children}
    </button>
  );
}

/** Small spinner shown inside a button while a form is sending. */
export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none", className)}
    />
  );
}
