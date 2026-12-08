import type { ButtonHTMLAttributes } from "react";

export function Button({ className = "", type = "submit", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={`rounded bg-brand px-5 py-3 font-medium text-white disabled:opacity-60 ${className}`} {...props} />;
}
