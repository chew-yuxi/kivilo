import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "marketing/.next/**",
    "marketing/out/**",
    "marketing/next-env.d.ts",
    "**/.wrangler/**",
    "out/**",
    "build/**",
    "mobile/build/**",
    // Playwright traces include copied browser bundles, not application source.
    "test-results/**",
    "playwright-report/**",
    "next-env.d.ts",
    // Prisma's generated client.
    "src/generated/**",
    // Worktrees, local store caches, and scratch temp outputs.
    ".claude/**",
    ".worktrees/**",
    ".pnpm-store/**",
    "tmp/**",
  ]),
]);

export default eslintConfig;
