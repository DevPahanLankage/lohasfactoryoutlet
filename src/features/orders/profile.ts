import { z } from "zod";
export const profileInputSchema = z
  .object({
    full_name: z.string().trim().min(1, "Enter your name.").max(200),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9 ()-]{9,32}$/, "Enter a valid phone number.")
      .or(z.literal("")),
  })
  .strict();
