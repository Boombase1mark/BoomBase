import { z } from "zod";

export const createTradeSchema = z.object({
  coin: z.string().regex(/^[a-zA-Z0-9]{1,25}$/),
  type: z.enum(["UP", "DOWN"]),
  amount: z.number().finite().positive().refine(value =>
    Number.isSafeInteger(Math.round(value * 100)) && Number(value.toFixed(2)) === value
  ),
  timeframe: z.number().int().refine(seconds => [60,120,180,360,600,1200,3600].includes(seconds)),
});


