import { readFile } from "node:fs/promises";
import path from "node:path";
import fg from "fast-glob";

export interface DirectiveAttrs {
  name: string;
  caption?: string;
  alt?: string;
  skip?: string;
  /** Tailwind max-w-* token (e.g. "sm", "md", "lg", "2xl"). Applied to both <img> tags. */
  width?: string;
  /** Tailwind max-h-* token (e.g. "96", "[500px]"). Applied to both <img> tags. */
  height?: string;
}

export function isSkipped(directive: Directive): boolean {
  const v = directive.attrs.skip;
  return v === "true" || v === "1" || v === "yes";
}

export interface Directive {
  filePath: string;
  relPath: string;
  matchStart: number;
  matchEnd: number;
  rawTag: string;
  attrs: DirectiveAttrs;
  lineNumber: number;
}

const DIRECTIVE_RE = /<Screenshot\b([\s\S]*?)\/>/g;
const ATTR_RE = /([a-zA-Z_][a-zA-Z0-9_-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{([^}]*)\})/g;

const IGNORE_DIRS = ["node_modules", ".git", ".screenshots", "snippets", "shots"];

function parseAttrs(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of raw.matchAll(ATTR_RE)) {
    const key = m[1];
    const value = m[2] ?? m[3] ?? m[4] ?? "";
    out[key] = value.trim();
  }
  return out;
}

function lineNumberAt(source: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) if (source.charCodeAt(i) === 10) line++;
  return line;
}

export async function findAllDirectives(docsRoot: string): Promise<Directive[]> {
  const files = await fg("**/*.mdx", {
    cwd: docsRoot,
    ignore: IGNORE_DIRS.map((d) => `${d}/**`),
    absolute: true,
  });

  const results: Directive[] = [];
  for (const filePath of files) {
    const source = await readFile(filePath, "utf8");
    const relPath = path.relative(docsRoot, filePath);
    for (const m of source.matchAll(DIRECTIVE_RE)) {
      const body = m[1];
      const attrs = parseAttrs(body);
      if (!attrs.name) {
        console.warn(
          `[skip] ${relPath}:${lineNumberAt(source, m.index!)} — <Screenshot> missing required name attribute`,
        );
        continue;
      }
      results.push({
        filePath,
        relPath,
        matchStart: m.index!,
        matchEnd: m.index! + m[0].length,
        rawTag: m[0],
        attrs: attrs as unknown as DirectiveAttrs,
        lineNumber: lineNumberAt(source, m.index!),
      });
    }
  }
  return results;
}

export function outputPath(
  directive: Directive,
  theme: "light" | "dark",
  imagesRoot: string,
  docsRoot: string,
): string {
  return path.join(docsRoot, imagesRoot, `${directive.attrs.name}-${theme}.png`);
}

export function imageWebPath(
  directive: Directive,
  theme: "light" | "dark",
  imagesRoot: string,
): string {
  const name = directive.attrs.name.split(path.sep).join("/");
  return `/${path.posix.join(imagesRoot, `${name}-${theme}.png`)}`;
}
