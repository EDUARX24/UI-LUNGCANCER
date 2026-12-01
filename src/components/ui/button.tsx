import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center whitespace-nowrap rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a78bfa] focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090b] disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default:
          "bg-[#a78bfa] text-[#0a0012] font-semibold hover:bg-[#c4b5fd] shadow-sm",
        destructive:
          "bg-[#dc2626] text-[#fafafa] font-semibold hover:bg-[#b91c1c] shadow-sm",
        outline:
          "border border-[#27272a] bg-[#121215] text-[#fafafa] hover:bg-[#18181b] hover:text-[#fafafa]",
        secondary:
          "border border-[#27272a] bg-[#18181b] text-[#fafafa] hover:bg-[#27272a]",
        ghost:
          "text-[#a1a1aa] hover:bg-[#18181b] hover:text-[#fafafa]",
        link: "text-[#a78bfa] underline-offset-4 hover:underline hover:text-[#c4b5fd]",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-lg px-3",
        lg: "h-11 rounded-lg px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

// eslint-disable-next-line react-refresh/only-export-components
export { Button, buttonVariants };
