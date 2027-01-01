// The tenant's permanent code. Used by the form and again by the server action (the real check).
export const CODE_LENGTH = 6;

export type NewCodeProblem = "shape" | "weak" | "differs";

/** Why a new code can't be used, or null when it can. `phone` is the tenant's phone key. */
export function newCodeProblem(code: string, again: string, phone: string): NewCodeProblem | null {
  if (!isCode(code)) return "shape";
  const steps = new Set([...code].slice(1).map((d, i) => Number(d) - Number(code[i])));
  // 111111, 123456, 654321, or a piece of the phone number, which is exactly what a stranger would try first.
  const run = steps.size === 1 && [0, 1, -1].includes([...steps][0]);
  if (run || phone.includes(code)) return "weak";
  return code === again ? null : "differs";
}

export function isCode(code: string): boolean {
  return new RegExp(`^[0-9]{${CODE_LENGTH}}$`).test(code);
}
