export const CRAFTS = ['Embroidery', 'Weaving', 'Jewelry & Silver', 'Pottery', 'Leather', 'Woodwork', 'Basketry', 'Other'] as const;
export const formatUSD = (cents: number) => `$${((cents || 0) / 100).toFixed(2)}`;
