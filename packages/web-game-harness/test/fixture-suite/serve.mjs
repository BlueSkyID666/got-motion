// Serves the package folder for the @playwright/test fixture suite.
import { serveFixtures } from "../helpers.mjs";

const server = await serveFixtures(Number(process.argv[2]));
console.log(`Serving ${server.url("/")}`);
