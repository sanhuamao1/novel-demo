import type { ChatTool } from '../../../core/protocol/aiRequest';

type JsonSchema = Record<string, unknown>;

function tool(name: string, description: string, parameters: JsonSchema): ChatTool {
  return { type: 'function', function: { name, description, parameters } };
}


/** Retrieval tools (executed against the DB). */
export const RETRIEVAL_TOOLS: ChatTool[] = [
  tool(
    'list_categories',
    '列出当前作品真实存在的分类及其卡片数量。\n\n仅在需要了解当前作品分类结构时使用。\n不需要为了查找某张卡片而先调用本工具。',
    { type: 'object', properties: {}, required: [] },
  ),
  tool(
    'search_cards',
    '在当前作品中查找已经存在的卡片，只返回精简索引。\n\n' +
      '适用：\n' +
      '- 根据人物、地点、组织等名称查找卡片。\n' +
      '- 根据已有设定内容查找相关卡片。\n' +
      '- 确认某个设定是否已经存在。\n\n' +
      '使用：\n' +
      '- 按名称查找优先匹配卡片标题和别名。\n' +
      '- 按内容查找使用 body。\n' +
      '- 需要同时匹配标题和正文时使用 both。\n' +
      '- 需要限制分类时传入 category。\n\n' +
      '不适用：\n' +
      '- 用户要求设计一个新设定。\n' +
      '- 用户要求根据灵感生成内容。\n' +
      '- 当前对话已经提供所需资料。\n\n' +
      '返回为空代表没有找到匹配的现有卡片。\n' +
      '不得根据推测补造检索结果。',
    {
      type: 'object',
      properties: {
        query: { type: 'string', description: '关键词；默认优先匹配标题和别名，无命中再匹配正文' },
        category: { type: 'string', description: '分类 key 或名称（如 character / 人物），省略=全部分类' },
        in: {
          type: 'string',
          enum: ['title', 'body', 'both'],
          description: '匹配范围：title=仅标题，body=仅正文，both=两者。省略时按标题优先、无命中再回退正文。',
        },
      },
      required: [],
    },
  ),
  tool(
    'list_cards',
    '列出当前作品某个分类中已经存在的全部卡片。\n只返回真实存在的卡片 ID 和标题。\n\n' +
      '仅当用户需要查看某分类全部卡片，\n' +
      '或当前任务确实需要了解该分类已有内容时使用。\n\n' +
      '不得用于寻找一个确定名称的卡片。',
    {
      type: 'object',
      properties: { category: { type: 'string', description: '分类 key 或名称' } },
      required: ['category'],
    },
  ),
  tool(
    'read_card',
    '读取当前作品中一张真实存在的卡片。\n\n' +
      'ID 必须来自当前会话之前的真实检索结果。\n' +
      '优先使用 sections 读取必要小节。\n' +
      '只有确实需要完整内容时才读取全文。\n' +
      '不得编造卡片 ID。',
    {
      type: 'object',
      properties: {
        id: { type: 'string', description: '卡片 id（必须来自已返回的检索结果，比如来自 search_cards / list_cards）' },
        sections: {
          type: 'array',
          description: '要读取的小节标题（可模糊匹配）；省略=全文',
          items: { type: 'string' },
        },
      },
      required: ['id'],
    },
  ),
  tool('read_connections', '读取当前范围内卡片之间的稳定关系、追踪对象和叙事节点。参数只能筛选已授权资料。写作范围仅返回稳定关系，叙事状态通过章节投影读取。', {
    type: 'object', properties: { id: { type: 'string', description: '可选的已读取卡片 ID' } }, required: [],
  }),
  tool(
    'read_template',
    '读取全局模板及其内部生成指引。\n\n' +
      '模板用于了解卡片结构和填写规范。\n' +
      '模板不代表当前作品中已经存在对应卡片。\n' +
      '即使当前没有绑定作品，也允许读取模板。',
    {
      type: 'object',
      properties: {
        id: { type: 'string', description: '模板 id（精确匹配，优先于 key/name）' },
        key: { type: 'string', description: '模板 key 或名称' },
        part: { type: 'string', enum: ['template', 'guide', 'all'], description: '按需读取模板结构或生成指南，默认完整内容' },
      },
      required: [],
    },
  ),
  tool(
    'read_chapter',
    '读取当前作品中真实存在的章节正文。\n\n' +
      '仅在用户任务依赖已有章节内容时使用。\n' +
      '不得虚构章节 ID 或读取其他作品的章节。',
    {
      type: 'object',
      properties: { id: { type: 'string', description: '章节 id' } },
      required: ['id'],
    },
  ),
];

/** Terminal tool names (carry the final result, handled by agentRuntime). */
export const TERMINAL_TOOL_NAMES = ['emit_cards', 'emit_connections', 'ask_question', 'propose_rename'] as const;
export type TerminalToolName = (typeof TERMINAL_TOOL_NAMES)[number];

export function isTerminalTool(name: string): name is TerminalToolName {
  return name === 'emit_cards' || name === 'emit_connections' || name === 'ask_question' || name === 'propose_rename';
}

/** Terminal tools. Their arguments ARE the structured result. */
export const TERMINAL_TOOLS: ChatTool[] = [
  tool(
    'emit_cards',
    '产出卡片时调用：把要新建或修改的卡片作为参数提交。\n' +
      '终结工具与检索工具分批调用。需要关联同轮新草稿时，允许 emit_cards 与 emit_connections 配对提交。\n' +
      '【卡片格式】\n' +
      '- 一张卡片只对应一个实体。\n' +
      '- categoryName 用分类名称本身，title 承担卡片名称，正文不另写名称或类型字段。\n' +
      '- 每张卡的 title 必须是具体名称，不能留空或写「未命名」。叙事线的线名就是卡片 title，正文不要写线名或线类型。\n' +
      '- 正文遵循模板小节顺序，省略没有内容的小节和字段。\n' +
      '- 章节、追踪对象和事件关联由关联功能维护，正文不生成重复清单。计划方向标为预期。\n' +
      '- 模板里每个字段的（括号提示）只是填写说明，不是正文：删除括号内容，写成「字段：值」。\n' +
      '- 单选字段只写选中的一项；多选字段用「、」连接，不罗列全部候选。\n' +
      '- 模板末尾的 ```guide 代码块是内部生成指引，只供你判断，禁止把其内容写入正文。\n' +
      '- 无内容或无意义的字段整行删除。\n' +
      '【新建与更新】\n' +
      '- 新建卡片：item 不带 id，只给 categoryName / title / contentMd。\n' +
      '- 更新已有卡片：item 必须带 id；contentMd 写更新后的【完整正文】。\n' +
      '- 仅修改卡片名称时使用 propose_rename，不同时提交仅改标题的卡片草稿。\n' +
      '- id 以检索结果（search_cards / read_card 等）里给出的卡片 id 为准；无法确认 id 时按新建处理（不带 id）。\n' +
      '【内容质量要求】\n' +
      '- 产出内容必须以用户提供的灵感和已经确认的信息为依据。\n' +
      '- 可以自主补充合理设定，但不能改变用户明确确定的核心前提。\n' +
      '- 不要为了填充字段而制造无意义的复杂内容。\n' +
      '- 不要将推测或推荐描述为用户已经确认的事实。\n' +
      '- 设定之间必须保持逻辑一致。\n' +
      '- 重要人物动机必须能够解释其行为。\n' +
      '- 核心冲突必须具有合理的产生原因。\n' +
      '- 故事前提、主角目标和主要阻碍之间必须存在明确联系。\n' +
      '- 不确定但不影响作品成立的内容可以暂时保留。',
    {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          description: '要产出的卡片列表',
          items: {
            type: 'object',
            properties: {
              initialState: { type: 'string', description: '新叙事线的初态，单独存储；其他卡片省略' },
              draftKey: { type: 'string', description: '需要关联新卡时填写本轮唯一临时键；新卡省略 id' },
              id: { type: 'string', description: '更新已有卡时填其真实 id；新建卡省略' },
              categoryName: { type: 'string', description: '分类名称，如「人物」「作品」' },
                title: { type: 'string', description: '具体卡片名称，不能为空或「未命名」；叙事线的线名填在这里，正文不重复' },
              contentMd: { type: 'string', description: '完整 Markdown 正文' },
            },
            required: ['categoryName', 'title', 'contentMd'],
          },
        },
      },
      required: ['items'],
    },
  ),
  tool('emit_connections', '提交独立叙事节点建议供作者确认。已有线和事件用真实卡片 ID，新增卡片用同轮 emit_cards 的 draftKey。可与 emit_cards 同批单独配对调用。数组顺序为线内建议顺序，不确认剧情发生。', {
    type: 'object', properties: { suggestions: { type: 'array', items: {
      type: 'object', properties: {
        key: { type: 'string' },
        line: { $ref: '#/$defs/ref' }, event: { $ref: '#/$defs/ref' },
        changeType: { type: 'string' }, changeDescription: { type: 'string' },
        stateBefore: { type: 'string' }, stateAfter: { type: 'string' },
      }, required: ['key', 'line', 'event'],
    } } }, required: ['suggestions'],
    $defs: { ref: { type: 'object', properties: {
      kind: { type: 'string', enum: ['card', 'draft'] }, id: { type: 'string' }, key: { type: 'string' },
    }, required: ['kind'] } },
  }),
  tool('propose_rename', '作者明确要求给已有卡片改名时提交改名建议。先查找并确认真实卡片 ID。应用会展示正文同步预览，由作者确认后写入。只求名字建议时不要调用。不要与 emit_cards 同时提交同一改名。', {
    type: 'object', properties: {
      cardId: { type: 'string', description: '已检索到的真实卡片 ID' },
      newTitle: { type: 'string', description: '确定的新名称' },
      keepOldAlias: { type: 'boolean', description: '是否保留旧名称为别名，默认是' },
    }, required: ['cardId', 'newTitle'],
  }),
  tool(
    'ask_question',
    `向作者确认重要创作决策的工具。

本工具必须单独调用；不要与检索工具或其他终结工具放在同一批调用中。

仅当存在无法在不改变作者创作意图的前提下合理决定的重大事项时使用。

使用前必须先进行独立分析：
- 是否可以根据已有信息合理推导？
- 是否可以由 AI 选择更合理的方案？
- 不同答案是否会明显改变作品定位、核心冲突或故事发展？

如果可以合理推导，不要提问。
如果只是普通设定缺失，不要提问。
如果用户要求直接生成，不要提问。

适合询问的内容：
- 故事核心发展方向。
- 会明显改变主线的关键选择。
- 具有重大影响的核心设定。
- 需要作者明确表达偏好的创作决策。

每次只询问一个核心决策。
提供有实质差异的候选方案。
必须提供 AI 推荐方案，并通过 recommended 标记。
推荐方案应当符合当前灵感和故事逻辑。

允许用户自定义或暂时跳过。
用户回答后继续创作，不重复询问已确认事项。

不设置固定访谈轮数。
本工具用于解决真正需要作者决定的问题，不用于收集所有缺失信息。`,
    {
      type: 'object',
      properties: {
        topic: { type: 'string', description: '问题所属维度，如「主角设定」' },
        question: { type: 'string', description: '问题正文' },
        multiple: { type: 'boolean', description: '是否可多选，默认 false' },
        allowCustom: { type: 'boolean', description: '是否允许自定义输入，默认 true' },
        options: {
          type: 'array',
          description: '候选选项',
          items: {
            type: 'object',
            properties: {
              label: { type: 'string', description: '选项标题' },
              desc: { type: 'string', description: '选项说明（可选）' },
              recommended: { type: 'boolean', description: '是否推荐（可选）' },
            },
            required: ['label'],
          },
        },
      },
      required: ['question', 'options'],
    },
  ),
];

/** Full tool set offered to the agent: retrieval + terminal. */
export const AGENT_TOOLS: ChatTool[] = [...RETRIEVAL_TOOLS, ...TERMINAL_TOOLS];

export const AGENT_TOOL_NAMES = AGENT_TOOLS.map(item => item.function.name);

