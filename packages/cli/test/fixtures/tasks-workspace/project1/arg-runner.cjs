const fs = require('node:fs');
const path = require('node:path');

// This runner is wired in as the task's shell executable, so the fully
// assembled command line (the task command followed by its quoted args)
// arrives as a single argv entry. Record it verbatim so tests can assert
// that argument values - including ones containing spaces - were quoted
// correctly when `tasks run` built the command string.
const commandString = process.argv[2] ?? '';
const outputFile = path.join(
  process.cwd(),
  process.env.ARG_OUTPUT_FILE || 'arg-output.json'
);

fs.writeFileSync(outputFile, JSON.stringify({commandString}));
console.log(`arg-runner:${process.env.TASK_LABEL}`);
process.exit(0);
