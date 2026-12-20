const fs = require('node:fs');
const [a, b] = process.argv.slice(2);
if (!a || !b) { console.error('用法 npm run eval:compare -- reportA.json reportB.json'); process.exit(1); }
const left = JSON.parse(fs.readFileSync(a, 'utf8'));
const right = JSON.parse(fs.readFileSync(b, 'utf8'));
if (left.version !== 1 || right.version !== 1 || !Array.isArray(left.results) || !Array.isArray(right.results)) {
  console.error('报告格式不受支持'); process.exit(1);
}
const summarize = r => !r ? '缺失' : r.error ? '错误' :
  (r.checks.filter(c => c.pass).length + '/' + r.checks.length) +
  (r.review ? ' 逻辑=' + r.review.logic : '');
const ids = new Set([...left.results, ...right.results].map(r => r.caseId));
console.table([...ids].map(id => {
  const x = left.results.find(r => r.caseId === id), y = right.results.find(r => r.caseId === id);
  return { case: id, A: summarize(x), B: summarize(y),
    promptChanged: x?.output?.promptHash !== y?.output?.promptHash };
}));
