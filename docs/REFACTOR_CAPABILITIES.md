# 重构：场景（scenes）→ 能力（capabilities）+ 预设（presets）

> 本文记录本次数据结构重构的设计决策与迁移方式。字段权威以 `DATA.md` 与
> `src/db/migrations.ts` 为准。

## 1. 为什么重构

原 `scenes` 表同时承担了五种职责：

- 入口分组（`role`: polish / summary / card / idea）
- 系统提示词正文（`system_prompt`）
- 模型覆盖（`scene_model_json`）
- 前置环境（`context_json`）
- 分类的卡片生成器绑定（`lore_categories.card_gen_scene_id`）

而且它混合了「全局 / 本书」「内置 / 自定义」四种组合，导致语义混乱。
关联内容还隐式藏在提示词文本里（`[[c:..]]` / `[[t:..]]`），UI 无法可靠增删。

## 2. 新的三层模型

| 层 | 是什么 | 存放 | 谁维护 |
|---|---|---|---|
| **能力 Capability** | chat / character / place / org / item / outline / idea / polish / summary | 代码注册表（`src/lib/capabilities.ts`） | 开发者，高级全局覆盖 |
| **预设 Preset** | 用户从一次对话保存的配置：能力 + 补充指令 + 关联内容 + 提示词片段 + 模型 | `presets` 表（按书） | 用户 |
| **会话配置 Session config** | 本次对话临时装配：能力 + 关联 + 片段 + 模型 | `ai_sessions.config_json` | 会话 |

初始化时只创建「能力（代码）」和「骨架模板（seed）」两类内置内容；**用户预设初始为空**。

## 3. id / key 统一约定

| 规则 | 内容 |
|---|---|
| `id` | 一律 `makeId()` 随机，绝不编码语义 |
| `key` | 可空稳定语义标识；全局表全局唯一，书级表 `(book_id, key)` 唯一 |
| 内置判定 | `key IS NOT NULL` |
| 定位 | 内置按 `key` 查，用户按 `id` 查；不解析 id 字符串 |
| 废弃 | `is_preset` / `is_builtin` / `preset_tpl_*` / `preset_scene_*` 前缀 |

## 4. 关联内容（ContentRef）

### 4.1 持久化层：`ContentRef`（唯一落库格式）

```ts
type ContentRef =
  | { kind: 'card'; id: string }                 // lore_items（含文档卡）
  | { kind: 'template'; id: string }             // md_templates
  | { kind: 'chapter'; id: string | 'current' }; // 'current' = 本章（运行时解析）
```

- 只有三种，对应系统里三种「内容表」。
- 「文档分类」本质就是一张卡片，不设独立类型。
- 「本章」是动态关联，用 `id:'current'` 哨兵，每次请求取当前章。

### 4.2 语义层：`CapabilitySource`（代码默认配方，不落库）

```ts
type CapabilitySource =
  | { kind: 'template'; key: string }    // 按 key → 模板 id
  | { kind: 'bookDoc'; key: string }     // 分类 key → 本书该文档卡 id
  | { kind: 'chapter'; current: true };  // → {kind:'chapter', id:'current'}
```

`resolveSources(db, bookId, sources)` 在**建会话 / 保存预设时**执行一次，把语义层
转成 `ContentRef[]` 落库。运行期只读 `ContentRef[]`，不再碰语义层。

> bookDoc 解析成具体卡片 id 后，若该文档卡被用户删掉，解析时跳过即可
> （内置的「作品 / 世界观」预设分类不可删，所以内置默认关联是安全的）。

## 5. 能力注册表

`src/lib/capabilities.ts` 定义只读能力：

```ts
type Capability = {
  key: string;
  name: string;
  icon: string;
  kind: 'chat' | 'action' | 'generator' | 'idea';
  prompt: string;                    // 生成要求（不含 ref 语法）
  output: 'text' | 'cards' | 'auto'; // 输出类型
  model?: ModelOverride;             // 默认模型参数
  sources: CapabilitySource[];       // 默认关联
  categoryKey?: string;              // 对应分类 key
};
```

| 能力 | output | 默认 sources |
|---|---|---|
| `chat` | auto | 无 |
| `polish` | text | 无（用选区） |
| `summary` | text | `chapter:current` |
| `idea` | cards | 全部骨架模板 key |
| `character` | cards | `template:character` + `bookDoc:work` + `bookDoc:world` |
| `place` | cards | `template:place` + work + world |
| `org` | cards | `template:org` + work + world |
| `item` | cards | `template:item` |

`relation` 本阶段不实现。

输出协议映射（替代原 `outputRequirementsForRole`）：

| output | 注入的「## 输出要求」 |
|---|---|
| `text` | 无 |
| `cards` | `SESSION_PROTOCOL` + `CARD_OUTPUT_RULES` |
| `auto` | `SESSION_PROTOCOL` |

## 6. system 组装

```
resolveConfig(session)
  ├ 能力 prompt（+ capabilityOverrides.prompt）+ 预设 instruction
  ├ refs = session.config_json.attachments（ContentRef[]）
  └ protocol = 由能力 output 决定

buildSystem(db, { bookId, prompt, refs, protocol, runtime })
  resolveRefs:
    card     → lore_items（label = 分类 · 标题）
    template → md_templates（label = 模板 · 名称）
    chapter  → runtime.chapter 或 getChapter
  → ## 生成要求 / ## 前置环境 / ## 关联内容 / ## 输出要求
```

系统提示词正文**不再解析** `[[c:..]]` / `[[t:..]]`（按用户要求，旧数据直接清库）。
`lib/refs.ts` 保留，继续服务卡片正文 / 消息内联引用。

## 7. 数据模型变更

### 7.1 `md_templates`

- 新增 `key TEXT NULL`（内置语义 key）。
- 删除 `is_preset`（`key IS NOT NULL` 即内置）。

### 7.2 `lore_categories`

- `preset_key` → 改名 `key`。
- 删除 `card_gen_scene_id`。
- 新增 `card_gen_capability TEXT NULL`（默认生成能力 key）。
- 新增 `card_gen_preset_id TEXT NULL`（可选的自定义生成器预设）。

### 7.3 新增 `presets`

```sql
id, book_id NOT NULL, name, icon,
capability_key, instruction,
attachments_json,  -- ContentRef[]
snippet_ids_json, model_json, sort, created_at, updated_at
```

### 7.4 新增 `prompt_snippets`

```sql
id, book_id NULL, name, content, sort, created_at, updated_at
```

（第一版：点击填入输入框；`book_id` 为 NULL 表示全局。）

### 7.5 `ai_sessions`

- 删除 `scene_id`。
- 新增 `capability_key TEXT NOT NULL DEFAULT 'chat'`。
- 新增 `preset_id TEXT NULL`。
- 新增 `config_json TEXT NOT NULL DEFAULT '{}'`（`{ attachments, snippetIds, instruction, model }`）。
- 删除 `anchor_type` / `anchor_id`（未使用）。

### 7.6 删除

`scenes`、`scene_templates`、`scene_cards`；`context_json` / `contexts` 机制。

### 7.7 高级能力覆盖（全局）

不建表，存 `app_settings.capabilityOverrides`：

```json
{ "character": { "prompt": "...", "model": { "max_tokens": 4096 } } }
```

只允许覆盖 `prompt` 与 `model`。

## 8. 迁移

开发期直接重建（用户已同意清库）：

1. `SCHEMA_VERSION → 11`：建新表、重建 `ai_sessions` / `lore_categories`、删旧表。
2. `PRESET_VERSION` bump：`syncPresetData` 清空旧业务数据；清空列表加入新表、移除 scenes。
3. `seed.ts` 按 `key` 幂等写骨架（随机 id），不再 seed scenes。
4. `createBook.ts` 不再复制生成器场景；分类写 `key` + `card_gen_capability`。

## 9. 关键代码落位

| 模块 | 文件 |
|---|---|
| 能力注册表 | `src/lib/capabilities.ts` |
| ContentRef / CapabilitySource / 解析 | `src/lib/contentRefs.ts` |
| 预设 CRUD | `src/db/repos/presets.ts` |
| 提示词片段 CRUD | `src/db/repos/promptSnippets.ts` |
| 能力覆盖读写 | `src/db/repos/capabilityOverrides.ts` |
| system 组装 | `src/ai/contextBuilder.ts` |
| 会话/流式 | `src/ai/conversationStore.ts` |

删除：`src/db/repos/scenes.ts`、`src/lib/sceneRole.ts`、`src/lib/sceneContexts.ts`、
`src/features/settings/SceneListScreen.tsx`、`SceneEditScreen.tsx`。

## 10. 输出路由 + 卡片新建/更新（v1）

### 输出模式（`protocolForOutput`）
三种模式共享 `REPLY_SCHEMA`（question / cards 的 JSON 形状 + 语法约束），只在指令上不同：

| output | 注入 | 语义 |
|---|---|---|
| `text` | `MODE_TEXT` | 只输出纯文本（润色 / 摘要） |
| `cards` | `REPLY_SCHEMA + CARD_OUTPUT_RULES + MODE_CARDS` | 必须输出一个 cards JSON（生成器 / 灵感起书） |
| `auto` | `REPLY_SCHEMA + CARD_OUTPUT_RULES + MODE_AUTO` | 按需求路由：text / question / cards（默认对话 / 预设） |

### 卡片的「新建 / 更新」
- 协议：card item 可带可选 `id`。带合法 id = 更新，不带 = 新建。
- 模型能看到的 id：`assembleSystem` 在关联内容的卡片标题后附 `[卡片ID: …]`（`ResolvedBlock.refId`）。
- 合法 id：只接受当前会话 `config_json.attachments` 里的 `card` ref；否则降级为新建。
- 采纳：`adoptCards` 的 `AdoptItem.id` 存在且属于本书 → `saveItem` 原地更新；否则按新建。
- 审核：独立的 `CardReviewScreen`（RootStack `CardReview: { messageId }`）；新建卡展示正文、更新卡展示 `buildDiff` 的 diff；按卡接受 / 全部接受；采纳后写入消息 `meta_json.adopted`。

### AI Tab 单一选择器
能力与预设互斥，共用一个选择器：选能力 = `capability_key` + `preset_id=null` + `resolveSources` 解析；选预设 = `preset_id` + 预设快照。均通过 `setSessionPreset` 重建 `config_json`。

## 11. 预设自包含 + 逐块接受（v2）

### 预设不再绑定能力
- `PresetEditScreen` 移除「能力」选择器；字段为：名称、提示词（可选）、关联内容、快捷提示词、**模型**。
- 保存时 `capability_key='chat'`，`instruction` 存用户提示词；模型选择写 `model_json`（provider + model）。
- 列表/抽屉副标题显示提示词摘要或「自定义」，不再显示能力名。

### 保存为预设
- AI Tab 弹自定义 sheet：名称 + 提示词（预填当前输入框文本，可留空）。
- 保存时把「当前能力 prompt + 会话 instruction + 弹框提示词」合并冻结进预设 `instruction`，并记录当前实际模型（`model_json`）；预设自此自包含，脱离能力。

### 逐块接受（CardReview）
- 更新卡把正文转成 `buildDiff` 的 segments；每个 change block 带勾选框（默认全选）。
- 「接受选中」按各卡的 applied 集合用 `applyDiff` 合成最终正文；「全部接受」忽略勾选、直接用完整新正文。
- 空白/等长内容保持不变；勾掉某块则该块保留旧行。
