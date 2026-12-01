import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("コメント検査はステージと作業ツリーを区別する", () => {
  const cwd = mkdtempSync(join(tmpdir(), "kibo-comments-"));
  const script = fileURLToPath(
    new URL("../scripts/check-comments.mjs", import.meta.url),
  );
  const check = (...args: string[]) =>
    spawnSync(process.execPath, [script, ...args], {
      cwd,
      encoding: "utf8",
    });

  try {
    execFileSync("git", ["init", "--quiet"], { cwd });
    writeFileSync(
      join(cwd, "kibo.ts"),
      'export const url = "https://example.com";',
    );
    execFileSync("git", ["add", "kibo.ts"], { cwd });
    writeFileSync(join(cwd, "kibo.ts"), "// コメント\nexport const count = 1;");
    assert.equal(check("--staged").status, 0);

    writeFileSync(
      join(cwd, "kibo.astro"),
      `<p title=\`キボ\${/* コメント */ 1}\` />`,
    );
    execFileSync("git", ["add", "kibo.ts", "kibo.astro"], { cwd });
    const result = check("--staged");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /kibo\.ts にコードコメント/);
    assert.match(result.stderr, /kibo\.astro にコードコメント/);

    rmSync(join(cwd, "kibo.ts"));
    rmSync(join(cwd, "kibo.astro"));
    assert.equal(check().status, 0);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
