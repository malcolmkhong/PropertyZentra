import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import { dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const eslintConfig = [...nextCoreWebVitals, ...nextTypescript, {
  rules: {
    // TypeScript rules
    "@typescript-eslint/no-explicit-any": "off",
    "@typescript-eslint/no-unused-vars": "off",
    "@typescript-eslint/no-non-null-assertion": "off",
    "@typescript-eslint/ban-ts-comment": "off",
    "@typescript-eslint/prefer-as-const": "off",
    "@typescript-eslint/no-unused-disable-directive": "off",
    
    // React rules
    "react-hooks/exhaustive-deps": "off",
    "react-hooks/purity": "off",
    "react/no-unescaped-entities": "off",
    "react/display-name": "off",
    "react/prop-types": "off",
    "react-compiler/react-compiler": "off",
    
    // Next.js rules
    "@next/next/no-img-element": "off",
    "@next/next/no-html-link-for-pages": "off",
    
    // General JavaScript rules
    "prefer-const": "off",
    "no-unused-vars": "off",
    "no-console": "off",
    "no-debugger": "off",
    "no-empty": "off",
    "no-irregular-whitespace": "off",
    "no-case-declarations": "off",
    "no-fallthrough": "off",
    "no-mixed-spaces-and-tabs": "off",
    "no-redeclare": "off",
    "no-undef": "off",
    "no-unreachable": "off",
    "no-useless-escape": "off",
  },
}, {
  // File size limit: split anything over 500 lines into smaller modules.
  // components/ui is the copied shadcn / prompt-kit kit and stays as upstream ships it.
  files: ["src/**/*.{ts,tsx}", "prisma/**/*.ts"],
  ignores: ["src/components/ui/**"],
  rules: {
    "max-lines": ["error", { max: 500 }],
  },
}, {
  // AI layer architecture boundaries: gateway, providers and wire adapters stay independent.
  files: ["src/lib/ai/gateway/**/*.ts"],
  rules: {
    "no-restricted-imports": ["error", {
      patterns: [{
        group: [
          "@/lib/ai/providers",
          "@/lib/ai/providers/*",
          "@/lib/ai/provider-config",
          "@/lib/ai/runtime",
          "@/lib/ai/runtime-config",
          "@/lib/ai/adapters/*",
          "@/lib/ai/model-discovery",
          "@/lib/ai/tools/*",
          "@/lib/core/db",
        ],
        message: "Gateway layer must depend only on src/lib/ai/contracts.",
      }],
    }],
  },
}, {
  files: ["src/lib/ai/adapters/**/*.ts"],
  rules: {
    "no-restricted-imports": ["error", {
      patterns: [{
        group: [
          "@/lib/ai/gateway",
          "@/lib/ai/gateway/*",
          "@/lib/ai/runtime",
          "@/lib/ai/runtime-config",
          "@/lib/ai/provider-config",
          "@/lib/ai/providers/custom",
          "@/lib/ai/tools/*",
        ],
        message: "Wire adapters must depend on contracts and shared adapter plumbing only.",
      }],
    }],
  },
}, {
  files: ["src/lib/ai/providers/**/*.ts"],
  rules: {
    "no-restricted-imports": ["error", {
      patterns: [{
        group: [
          "@/lib/ai/gateway",
          "@/lib/ai/gateway/*",
          "@/lib/ai/adapters/*",
          "@/lib/ai/runtime",
          "@/lib/ai/runtime-config",
          "@/lib/ai/provider-config",
        ],
        message: "Provider layer must not import gateway, wire adapters or runtime orchestration.",
      }],
    }],
  },
}, {
  ignores: ["node_modules/**", ".next/**", "out/**", "build/**", "next-env.d.ts", "skills", "public/**/*.mjs", "docs/**", "agent-ctx/**"]
}];

export default eslintConfig;
