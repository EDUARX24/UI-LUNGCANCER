import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa] focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090b]",
  {
    variants: {
      variant: {
        default:
          "bg-[#a78bfa]/15 text-[#c4b5fd] border-[#a78bfa]/30",
        clinical:
          "bg-[#a78bfa]/15 text-[#c4b5fd] border-[#a78bfa]/30",
        secondary:
          "bg-[#18181b] text-[#a1a1aa] border-[#27272a]",
        destructive:
          "bg-[#3b1111]/50 text-[#fca5a5] border-[#ef4444]/40",
        success:
          "bg-[#065f46]/30 text-[#34d399] border-[#065f46]/50",
        outline: "text-[#fafafa] border-[#27272a]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export { Badge, badgeVariants };
