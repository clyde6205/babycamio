import * as React from "react";
import { Eye, EyeOff } from "lucide-react";

import { cn } from "@/lib/utils";
import { T } from "@/lib/tx";

const base =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-base ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm";

// Every <Input type="password" /> in the app gets a tap-to-show/hide eye, so sign-in, sign-up,
// reset, settings and admin password boxes all behave the same.
const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    const [visible, setVisible] = React.useState(false);
    if (type === "password") {
      const label = visible ? T("Hide password") : T("Show password");
      return (
        <div className="relative w-full">
          <input type={visible ? "text" : "password"} className={cn(base, "pr-12", className)} ref={ref} {...props} />
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={label}
            aria-pressed={visible}
            title={label}
            disabled={props.disabled}
            className="absolute inset-y-0 right-0 flex w-12 items-center justify-center opacity-70 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-r-md"
          >
            {visible ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
          </button>
        </div>
      );
    }
    return <input type={type} className={cn(base, className)} ref={ref} {...props} />;
  },
);
Input.displayName = "Input";

export { Input };
