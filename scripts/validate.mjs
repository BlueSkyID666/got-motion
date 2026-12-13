// Checks data/ and prints every problem. Exit code 1 if there are any.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listEntries, readDirectory, validateDirectory } from "./lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const directory = await readDirectory(path.join(root, "data"));
const problems = validateDirectory(directory);
if (problems.length > 0) {
  console.error(`data/ has ${problems.length} problem(s):`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log(`data/ is valid: ${listEntries(directory).length} entries in ${directory.categories.length} categories.`);
