# 阶段 6 质量评估与回归验证

## 6A 固定样例

`src/ai/evaluation/cases.ts` 包含灵感、卡片创建与改名、检索、提问、上下文样例。独立评估使用虚构人物，不读取应用数据库。

## 6B 确定性检查

`checks.ts` 检查灵感行数及题材前缀、卡片标题和 ID、工具调用与文本要求。Jest 同时运行现有 Agent、改名、记忆、上下文和工具权限测试。检查项只能验证明确的结构和行为，不能证明故事合理。

## 6C 创作质量

可选模型评审输出逻辑、因果、一致性、指令遵循的 1～5 分和依据。评审格式错误单独记录。评分供人工比较，模型评分存在波动。

## 6D 模型和提示词对比

需要 Node.js 22.11 或以上。设置环境变量后手动运行，接口需兼容 OpenAI Chat Completions。调用会消耗 API 额度。

```powershell
$env:EVAL_BASE_URL = "https://你的接口地址/v1"
$env:EVAL_API_KEY = "你的密钥"
$env:EVAL_MODEL = "模型名称"
# 可选，开启额外付费评审
$env:EVAL_JUDGE = "1"
# 可选，默认与生成模型相同
$env:EVAL_JUDGE_MODEL = "评审模型"
# 可选：ideas、cards、retrieval、collaboration、context
$env:EVAL_SUITE = "cards"
npm run eval:live
```

未设置 EVAL_SUITE 时运行全部样例。取消可选配置可使用 Remove-Item Env:EVAL_SUITE 等命令。密钥仅从环境变量读取，不写入报告。报告保存在被 Git 忽略的 eval-results 目录，包含输入、输出、工具记录、提示词哈希、耗时和评审结果。报告可能含生成内容，请妥善保管。

```powershell
npm run eval:compare -- eval-results/第一份.json eval-results/第二份.json
```

## 6E 验证

```powershell
npm run typecheck
npm test -- --runInBand
npm run lint
node scripts/evaluation/smoke.cjs
```

最后一项通过本地模拟 HTTP 服务验证评估报告、评审解析与对比，不访问外部模型。

## 边界

真实模型评估复用应用提示词、工具定义和 HTTP 请求实现，使用独立的非流式工具循环及固定检索数据。它不覆盖手机端数据库、流式传输或完整会话恢复。现有 Jest 测试负责覆盖应用 Runtime 的相关行为。评估报告用于人工判断，暂无自动质量分数门槛。
