import { readFile, writeFile } from "node:fs/promises";
import type { Directive } from "./parse-directives.ts";
import { findAllDirectives, imageWebPath, isSkipped } from "./parse-directives.ts";
import type { ScreenshotsConfig } from "../../screenshots.config.ts";

function escapeAttr(value: string): string {
  return value.replace(/"/g, "&quot;");
}

const CSS_LENGTH_RE = /^\d+(\.\d+)?(px|rem|em|vh|vw|%)$/;

function buildFrame(directive: Directive, config: ScreenshotsConfig): string {
  const caption = directive.attrs.caption?.trim() ?? "";
  const alt = directive.attrs.alt?.trim() ?? caption;
  const width = directive.attrs.width?.trim();
  const height = directive.attrs.height?.trim();
  const lightSrc = imageWebPath(directive, "light", config.imagesRoot);
  const darkSrc = imageWebPath(directive, "dark", config.imagesRoot);
  const captionAttr = caption ? ` caption="${escapeAttr(caption)}"` : "";
  const altAttr = escapeAttr(alt);

  // Tailwind tokens go through classes; raw CSS lengths (e.g. "600px") go through inline style
  // because Mintlify doesn't run Tailwind JIT and arbitrary classes like max-h-[600px] don't render.
  const isLength = (v: string | undefined): boolean => !!v && CSS_LENGTH_RE.test(v);
  const classes: string[] = [];
  const styles: string[] = [];
  if (width) {
    if (isLength(width)) styles.push(`maxWidth: "${width}"`);
    else classes.push(`max-w-${width}`);
  }
  if (height) {
    if (isLength(height)) styles.push(`maxHeight: "${height}"`);
    else classes.push(`max-h-${height}`);
    classes.push("w-auto");
  }
  if (width || height) classes.push("mx-auto");
  const classAttr = classes.length ? ` ${classes.join(" ")}` : "";
  const styleAttr = styles.length ? ` style={{ ${styles.join(", ")} }}` : "";

  return [
    `<Frame${captionAttr}>`,
    `  <img src="${lightSrc}" className="dark:hidden block${classAttr}"${styleAttr} alt="${altAttr}" />`,
    `  <img src="${darkSrc}" className="hidden dark:block${classAttr}"${styleAttr} alt="${altAttr}" />`,
    `</Frame>`,
  ].join("\n");
}

export async function syncFile(
  filePath: string,
  docsRoot: string,
  config: ScreenshotsConfig,
): Promise<boolean> {
  const allDirectives = await findAllDirectives(docsRoot);
  const directives = allDirectives
    .filter((d) => d.filePath === filePath)
    .sort((a, b) => b.matchStart - a.matchStart);

  if (!directives.length) return false;

  let source = await readFile(filePath, "utf8");
  let changed = false;

  for (const directive of directives) {
    const before = source.slice(0, directive.matchEnd);
    const after = source.slice(directive.matchEnd);

    const leadingWs = after.match(/^\s*/)![0];
    const afterWs = after.slice(leadingWs.length);
    const existing = afterWs.match(/^<Frame\b[\s\S]*?<\/Frame>/);

    let next: string;
    if (isSkipped(directive)) {
      // Skipped directives have no Frame. Strip any existing one.
      next = existing ? before + "\n\n" + afterWs.slice(existing[0].length) : source;
    } else {
      const canonical = buildFrame(directive, config);
      if (existing) {
        const tail = afterWs.slice(existing[0].length);
        next = before + "\n\n" + canonical + tail;
      } else {
        next = before + "\n\n" + canonical + after;
      }
    }

    if (next !== source) {
      source = next;
      changed = true;
    }
  }

  if (changed) await writeFile(filePath, source);
  return changed;
}

export async function syncAll(
  filePaths: Iterable<string>,
  docsRoot: string,
  config: ScreenshotsConfig,
): Promise<string[]> {
  const unique = [...new Set(filePaths)];
  const changed: string[] = [];
  for (const filePath of unique) {
    if (await syncFile(filePath, docsRoot, config)) changed.push(filePath);
  }
  return changed;
}
