// Helper for tests/test_model.py: reads rows (JSON) from stdin, prints the
// browser model's scores (JSON) to stdout, using the exact files the website ships.
const path = require("path");
const web = path.join(__dirname, "..", "web");
const MODEL = require(path.join(web, "model.js"));
const predict = require(path.join(web, "predict.js"));

let input = "";
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  const rows = JSON.parse(input);
  process.stdout.write(JSON.stringify(rows.map((r) => predict(MODEL, r))));
});
