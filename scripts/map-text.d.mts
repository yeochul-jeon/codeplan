import type { Plugin } from "esbuild";

export function mapText(): string;
export const forEsbuild: Plugin;
export const forVite: { name: string; enforce: "pre"; resolveId(id: string): string | null; load(id: string): string | null };
