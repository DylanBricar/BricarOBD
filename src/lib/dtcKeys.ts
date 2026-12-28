/** A code can be in the current list and in the history: they need two keys. */
export const historyKey = (code: string) => `hist-${code}`;

/** SAE J2012 leaves these ranges to each maker: one code has several meanings. */
export const isManufacturerCode = (code: string): boolean => /^(?:P1|P3[0-3]|[BCU][12])/i.test(code);
