/** A code can be in the current list and in both histories: each needs its own key. */
export const historyKey = ({ code, vin }: { code: string; vin?: string }) => `hist-${vin ? "own" : "unknown"}-${code}`;

/** SAE J2012 leaves these ranges to each maker: one code has several meanings. */
export const isManufacturerCode = (code: string): boolean => /^(?:P1|P3[0-3]|[BCU][12])/i.test(code);
