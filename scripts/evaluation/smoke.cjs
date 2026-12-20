const http = require('node:http');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = process.cwd();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-eval-'));
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', x => body += x);
  req.on('end', () => {
    const data = JSON.parse(body);
    const prompt = data.messages[0].content;
    let content = '[科幻] 船长寻找船员。\n[现实] 老师重开学校。\n[历史] 商人寻找失散的弟弟。';
    if (prompt.includes('质量评审')) content = JSON.stringify({logic:4,causality:4,consistency:4,instruction:5,evidence:'动机明确'});
    res.writeHead(200, {'Content-Type':'application/json'});
    res.end(JSON.stringify({choices:[{message:{content},finish_reason:'stop'}]}));
  });
});
server.listen(0, '127.0.0.1', () => {
  const child = spawn(process.execPath, [path.join(root, 'scripts/evaluation/live.cjs'), '--live'], {
    cwd: dir, env: {...process.env, EVAL_BASE_URL:'http://127.0.0.1:' + server.address().port,
      EVAL_API_KEY:'test', EVAL_MODEL:'mock', EVAL_SUITE:'ideas', EVAL_JUDGE:'1'}, stdio:'inherit'
  });
  child.on('exit', code => {
    server.close();
    if (code !== 0) process.exitCode = 1;
    else {
      const file = path.join(dir, 'eval-results', fs.readdirSync(path.join(dir, 'eval-results'))[0]);
      const report = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!report.results[0].checks[0].pass || report.results[0].review.logic !== 4) process.exitCode = 1;
      const compare = spawn(process.execPath, [path.join(root, 'scripts/evaluation/compare.cjs'), file, file], {stdio:'inherit'});
      compare.on('exit', c => { if (c) process.exitCode = 1; });
    }
  });
});
