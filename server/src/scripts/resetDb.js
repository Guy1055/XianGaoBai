import { pool } from "../db.js";
import { resetDb } from "../dbSetup.js";

const withSeed = process.argv.includes("--seed");

resetDb({ seed: withSeed })
  .then(() => {
    console.log(withSeed ? "DB reset with seed completed" : "DB reset to empty completed");
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
