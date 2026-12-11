import { checkNebius } from "../src/lib/nebius";

checkNebius().then(
  ({ model }) => console.log(`Token Factory returned a validated completion from ${model}.`),
  (error: Error) => {
    console.error(`Nebius connectivity check failed. ${error.message}`);
    process.exitCode = 1;
  },
);
