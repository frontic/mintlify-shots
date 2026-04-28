import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import config from "../screenshots.config.ts";
import { runLoginFlow } from "./lib/auth.ts";
import { type Directive, findAllDirectives, isSkipped, outputPath } from "./lib/parse-directives.ts";
import { syncAll } from "./lib/mdx-sync.ts";

const DOCS_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

interface CliOptions {
  force: boolean;
  login: boolean;
  sync: boolean;
  dryRun: boolean;
  name?: string;
  file?: string;
}

function parseCli(): CliOptions {
  const { values } = parseArgs({
    options: {
      force: { type: "boolean", default: false },
      missing: { type: "boolean", default: false },
      login: { type: "boolean", default: false },
      "no-sync": { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      name: { type: "string" },
      file: { type: "string" },
      help: { type: "boolean", default: false },
    },
    allowPositionals: false,
  });

  if (values.help) {
    printHelp();
    process.exit(0);
  }

  return {
    force: values.force ?? false,
    login: values.login ?? false,
    sync: !(values["no-sync"] ?? false),
    dryRun: values["dry-run"] ?? false,
    name: values.name,
    file: values.file,
  };
}

function printHelp(): void {
  console.log(`
Usage: pnpm shots [options]

Runs Playwright tests in shots/, then rewrites the <Frame> block after each
<Screenshot> directive in MDX. Each test runs twice (light + dark project).

Options:
  --missing        Only run tests whose PNG pair is incomplete (default)
  --force          Recapture screenshots even if the PNGs already exist
  --name <stem>    Only run the test whose directive name attribute equals <stem>
  --file <path>    Only run tests for directives inside this MDX (relative to docs root)
  --login          Open a headful browser to log in; save storageState to ${config.authStatePath}
  --no-sync        Don't rewrite <Frame> blocks in MDX after the run
  --dry-run        Print the planned grep + affected MDX files, exit without running
  --help           Show this help
`);
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function filterDirectives(directives: Directive[], opts: CliOptions): Directive[] {
  return directives.filter((d) => {
    if (opts.name && d.attrs.name !== opts.name) return false;
    if (opts.file) {
      const target = path.resolve(DOCS_ROOT, opts.file);
      if (d.filePath !== target) return false;
    }
    return true;
  });
}

function needsCapture(directive: Directive): boolean {
  const light = outputPath(directive, "light", config.imagesRoot, DOCS_ROOT);
  const dark = outputPath(directive, "dark", config.imagesRoot, DOCS_ROOT);
  return !existsSync(light) || !existsSync(dark);
}

function buildGrep(directives: Directive[]): string {
  const alternatives = directives.map((d) => ` ${escapeRegex(d.attrs.name)}$`);
  return alternatives.join("|");
}

async function run(): Promise<void> {
  const opts = parseCli();

  if (opts.login) {
    const loginUrl = new URL(config.loginUrl, config.baseUrl).toString();
    const authPath = path.resolve(DOCS_ROOT, config.authStatePath);
    await runLoginFlow(loginUrl, authPath);
    return;
  }

  const directives = await findAllDirectives(DOCS_ROOT);
  const scoped = filterDirectives(directives, opts);
  const captureable = scoped.filter((d) => !isSkipped(d));
  const skipped = scoped.length - captureable.length;
  const toRun = opts.force ? captureable : captureable.filter(needsCapture);

  console.log(
    `Found ${directives.length} directive(s); ${scoped.length} in scope${skipped ? ` (${skipped} skipped)` : ""}; ${toRun.length} need capture.`,
  );

  if (toRun.length) {
    console.log("Will capture:");
    for (const d of toRun) {
      console.log(`  • ${d.relPath}:${d.lineNumber} — ${d.attrs.name}`);
    }
  }

  if (opts.dryRun) {
    if (toRun.length) console.log(`\nGrep: ${buildGrep(toRun)}`);
    console.log("\n--dry-run set, exiting without running.");
    return;
  }

  const authPath = path.resolve(DOCS_ROOT, config.authStatePath);
  if (toRun.length && !existsSync(authPath)) {
    console.warn(
      `\nNo auth state at ${config.authStatePath}. Run \`pnpm shots:login\` first if your app requires login.`,
    );
  }

  let playwrightStatus = 0;
  if (toRun.length) {
    const args = ["exec", "playwright", "test"];
    const grep = buildGrep(toRun);
    if (grep) args.push("--grep", grep);

    console.log(`\n$ pnpm ${args.join(" ")}`);
    const result = spawnSync("pnpm", args, { cwd: DOCS_ROOT, stdio: "inherit" });
    playwrightStatus = result.status ?? 1;
    if (playwrightStatus !== 0) {
      console.error(
        `\nPlaywright exited with code ${playwrightStatus} — running MDX sync anyway so any shots that did capture get their <Frame> blocks updated`,
      );
    }
  } else {
    console.log("\nNo tests to run.");
  }

  if (opts.sync) {
    const filesToSync = new Set(scoped.map((d) => d.filePath));
    const changed = await syncAll(filesToSync, DOCS_ROOT, config);
    if (changed.length) {
      console.log(`\nSynced ${changed.length} MDX file(s):`);
      for (const f of changed) console.log(`  • ${path.relative(DOCS_ROOT, f)}`);
    } else {
      console.log(`\nAll <Frame> blocks already in sync.`);
    }
  }

  if (playwrightStatus !== 0) process.exit(playwrightStatus);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
