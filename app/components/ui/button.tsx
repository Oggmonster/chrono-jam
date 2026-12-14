import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "~/lib/utils";

const buttonVariants = cva(
  "press inline-flex cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap rounded-2xl border-[3px] border-ink font-bold text-ink shadow-[0_4px_0_var(--ink)] disabled:pointer-events-none disabled:opacity-45",
  {
    variants: {
      variant: {
        default: "bg-coral hover:bg-[#ff7478]",
        success: "bg-mint hover:bg-[#6cebb4]",
        accent: "bg-butter hover:bg-[#ffdc66]",
        secondary: "bg-lilac hover:bg-[#d7c9ff]",
        outline: "bg-white hover:bg-muted",
        ghost:
          "border-transparent bg-transparent text-inherit shadow-none hover:bg-current/10 active:shadow-none [--press-depth:1px]",
      },
      size: {
        default: "h-11 px-4 text-base",
        sm: "h-9 rounded-xl px-3 text-sm shadow-[0_3px_0_var(--ink)] [--press-depth:3px]",
        lg: "h-14 px-6 text-lg",
        xl: "h-[4.5rem] px-8 font-display text-2xl font-normal shadow-[0_6px_0_var(--ink)] [--press-depth:6px]",
        icon: "h-11 w-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot : "button";

  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}

export { Button, buttonVariants };
