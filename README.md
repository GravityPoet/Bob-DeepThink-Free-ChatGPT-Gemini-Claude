# Bob-DeepThink-Free-ChatGPT-Gemini-Claude

Bob 多协议 AI 翻译插件。使用同一套配置接入 OpenAI 兼容网关、Gemini、Claude 与 AWS Bedrock，支持流式输出与 Markdown。

插件免费；API 账号、模型权限、配额及费用由所选服务商提供。名称中的 Free 不代表所有模型或接口免费。

## 0.3.6 开发版 · 自动中英方向

Bob 目标语言选「自动」时，中文（含繁体、粤语、文言文）译成英文；英文及其他语言译成简体中文。手动指定的不同目标语言仍生效。自动模式结合 [Bob 提供的源语言](https://bobtranslate.com/plugin/quickstart/translate.html) 与正文判断，不再直接采用 `detectTo`。OCR 仍只转录，不负责翻译。

流式和非流式共用检查。自动模式下，正文完全回显或明显缺少目标语言文字时会提示错误，**不会因此重发**。代码、网址、编号和部分专名可以保留；极短文本、专名、只有汉字的日语和混合语言可能误判，必要时手动指定语言。此检查不判断译文语义。

## 0.3.5 开发版 · 截图清单分行

CPA 识别到多行纯文本清单时，在一次翻译请求里给每项加临时行号。即使模型把各项连写，也能按行号还原重复项、缩进和段间空行，流式预览不显示行号。若行号被丢弃但实际行数完整，按顺序显示；若无法可靠对应，提示错误而不重复请求。Markdown、代码、普通单行和其他供应商沿用原路径。

翻译只能利用 Bob 交给插件的原文。若截图内容在输入框中已被合成一段，先检查 OCR 排版和 Bob 的换行预处理，不要把卡片宽度造成的折行当作原文换行。

## 0.3.4 开发版 · 模型切换和流式完整性

- 选择「Muse Ember 1.1」或填写网关实际 ID。兼容线路下，之前选的关闭、`minimal` 在本次请求中改用 `low`，不回写设置；切回其他模型保留原选择。想优先降低推理等待可明确选 `low`，「跟随模型」仍使用上游默认值。[Meta 档位说明](https://dev.meta.ai/docs/reasoning)
- Gemini 和 AWS Converse 的完整端点含模型名时，按地址里的实际模型判断思考和温度。`/models` 展示已知档位及目录提供的限制，不增加翻译前置请求。
- 多段 Responses 不再只剩最后一段，保留重复字符，忽略终止后的文本。仅真正空的成功流可在原超时内回退一次；错误、拒绝、工具调用、仅思考和异常正文不重发。仅返回空 HTML 不再通过验证。
- CPA 等线路可恢复超过 12 行的短菜单（原文未超过 800 字符且只差空白）；不靠空格猜测换行。不含 HTML 或强调符号时跳过相应逐帧清理，保留原有空行。实际首字时间仍受上游和 Bob 刷新影响。

## 0.3.0 CPA/OCR HTML 标签清理

- 修复 OpenDocRouter OCR 把截图按钮识别成 `<button>Previous</button>`、`<button>Next</button>` 后传给翻译插件的问题；OCR 层现在只保留按钮文字。
- 翻译结果层增加兜底：普通源文本中的模型生成 UI HTML 包装会被清理，流式中途结果与最终结果一致；源文、代码块和行内 HTML 示例保持原样。
- CPA、Fireworks、OpenRouter 和其他供应商共用同一格式边界，避免同类结果出现乱码标签。

## 0.3.1 Fireworks DeepSeek 首字延迟优化

- Fireworks 的 DeepSeek V4.1 Flash 1017 普通翻译现在采用与 Bob 官方 Fireworks 服务一致的短提示模板，减少无关提示带来的额外推理。
- 未填写翻译温度时，这个 Fireworks 模型默认使用 `temperature: 0`；其他模型和用户显式填写的温度保持原有行为。
- 输出上限仍按“默认（不发送）”处理，不额外发送 `max_tokens` 或 `max_completion_tokens`。
- 同一 Fireworks Key、模型和短文本的本机 A/B 实测，首个可见译文中位时间从约 1.91 秒降到约 1.47 秒。实际速度仍受上游排队和模型负载影响。

## 0.3.2 审查修复（已包含在 0.3.3）

- 补齐 `gpt-6.1-terra` 与 `gpt-6-luna` 的预设和思考档位识别，带供应商前缀的 GPT 模型也能正确映射。
- Claude Messages 默认自动发送官方必需的 `max_tokens: 4096`，避免原生接口因缺少必需字段失败。
- Gemini 2.5 在输出上限选择默认时保留服务商默认上限，思考档位不再被本地 4096 预检错误拦截。
- 超时和自定义输出上限改为严格整数校验，输入错误会在请求前给出明确提示。

这些修复已包含在公开发布的 0.3.3 中。

## 0.3.3 多行纯文本显示

- 普通菜单、标签和聊天多行文本在 `query.originalText` 与 `query.text` 的非空白内容一致、且确认不是英文软换行时恢复原始视觉行；内容不一致时继续使用 Bob 预处理文本。
- 5 行短标签仍走普通短提示；相关提示明确保留行、空行、Tab/缩进、重复行和顺序。长文章、Markdown、代码、标签、Fireworks 原短提示及 CPA 等既有路径保持保护。
- Bob 1.21+ 对可识别的纯文本逐行结果使用 `content.format: "lines"`，其中 `content.text` 保持带换行的字符串；有空行、行数不匹配、流式中途帧、思考或 Markdown 时回退既有格式，不猜行、不增加请求。

0.3.3 已发布标准、legacy 和 AWS IAM 安装包，并在本机 Bob 1.22.0 安装验收；标准与 legacy 公开更新源已指向 v0.3.3。

## 0.2.9 排版与符号审计修复

- 修复普通长文本和多段纯文本被误标为 Markdown，模型偶发返回 `**...**` 时导致 Bob 错误显示加粗的问题。
- 原文没有粗体时，提示词明确禁止新增强调标记，结果层会清理模型新增的成对 `**...**` / `__...__` 包裹；代码、字面标签和原文已有强调不改写。
- 新增中文、emoji、短横线/长横线/破折号、文件名下划线、算术星号、表格、代码和流式中途帧回归。

## 0.2.8 翻译代码块修复

- ` ```text ... ``` `、` ```plain ... ``` ` 等文本围栏现在翻译其中的自然语言，同时保留围栏；JavaScript、Python、Shell 等真正代码块继续原样保护。
- 修复 Bob 把单行文本围栏视觉换行后整段原样回显、看起来“完全不翻译”的问题。
- 普通长文本和多段纯文本继续使用完整提示词，但结果按纯文本显示；原文没有粗体时，模型偶发返回的 `**...**` 不会把译文错误显示为加粗。原文已有 Markdown 强调、标题、列表、表格或代码时仍保留对应排版。

## 0.2.7 CPA 流式速度优化

- 针对 `https://api.chordvox.com/cliproxy` 使用精简但等价的翻译提示：语言方向和格式要求集中在 system prompt，用户消息只保留原文，减少 CPA 网关首字节等待。
- 普通短文本对其他供应商也使用精简提示；检测到 Markdown、表格、代码、HTML、链接、特殊标签或长文本时自动恢复完整提示，优先保留排版和代码效果。
- 保留 `stream=true`、Markdown/代码保护、取消、错误处理和一次空流回退；其他供应商继续使用原有提示路径。
- 同一 CPA Endpoint、模型和有效凭据实测三轮首字节约 **2.48–3.72 秒**；旧提示路径约 **7 秒上下**，具体速度仍受上游排队和模型负载影响。

## 0.2.4 可调翻译温度

- 在服务设置中新增“翻译温度”：留空跟随模型，支持时可填写小数或 `0`；标准版、legacy 版与 AWS IAM 版均提供。
- “输出上限”默认按协议处理。支持省略的协议让服务商使用默认上限，Claude Messages 按官方要求使用 4096；选择具体数值或自定义时才发送对应 Token 上限。
- 按六种协议发送原生温度字段，流式输出、空流回退与“验证”使用相同设置。
- 按模型、接口版本及思考状态检查兼容性。已知不支持、已弃用或越界时在请求前提示修正，不静默忽略温度或关闭思考。[兼容规则](docs/protocols.md#翻译温度)

## 0.2.3 模型选择、协议维护与显示修复

- **单插件模型目录**：常用模型在 Bob 原生下拉中选择；在输入翻译中输入 `/models` 查询服务商目录，输入 `/models 关键词` 筛选。无需另外安装 App 或授权读取 Bob 配置。
- **按模型映射思考强度**：补齐 `minimal`、`xhigh`、`max` 和显式关闭，区分 GPT、Claude、Gemini 与 SiliconFlow 的支持范围及原生参数，提前拦截已知无效组合。
- **协议更新**：加入稳定版 Gemini Interactions，保持无状态请求；Claude Messages 更新到 `2026-10-21`，旧 Bedrock Runtime 维持所需版本；AWS Converse 加入二进制流式解码和完整性检查。

- 修正 `onStream` 的 `{ result: ... }` 回调包装，使 Bob 在请求完成前持续显示译文。
- 新增按 Bob 回调结构读取中途结果的回归测试，避免仅验证网络分包就误判界面流式通过。
- Markdown 输入改用 Bob 的 `originalText`，保留预处理可能移除的标题、加粗、斜体与嵌套缩进；普通文本继续使用 Bob 的预处理结果。
- 行内代码与围栏代码块在本地保护并原样还原，保留标识符、代码内容、缩进和字面标签，减少上游改写代码。
- 图标使用用户提供的渐变闪电设计，放大主体、提高小尺寸清晰度，保留白色底板与原图标标识符。
- 保留原名称、供应商、模型及服务配置。

## 0.2.2 流式与排版修复

- 只把响应开头的思考包装作为推理内容，保留代码、正文和原文中的字面标签。
- 对原文中的 `<think>` / `<reasoning>` 标签进行保护并在本地还原；上游未完整返回时明确报错。
- 半截思考标签和保护标记不闪进正文，流式不提交空内容帧。
- 新增标题、列表、表格、代码与标签边界回归；保留原名称和服务设置。

## 0.2.1 设置精简

- 保留原插件名称与标识符；通用设置从 14 项减为 10 项，供应商、地址、密钥和模型优先。
- 通用版移出 AWS IAM 凭据和区域字段；AWS API Key 仍使用普通 API Key 输入框。
- IAM / STS 用户可按需安装 [AWS IAM 专用包](DeepThink-AWS-IAM.bobplugin)，在 Bob 的添加服务菜单选择专用插件。两种插件可以并存。
- AWS 签名模块仅在实际使用 SigV4 时加载。

> Bob 公开的设置 schema 只有输入框和下拉菜单，没有条件显示或折叠组件，见 [官方说明](https://bobtranslate.com/plugin/quickstart/info.html)。因此采用独立 IAM 设置入口。已有 IAM 用户请先保留原插件并配置专用服务；升级通用版不会自动迁移 IAM 凭据。

## 0.2.0 升级

- **译文完整性**：修复重复字符被删、完整快照重复拼接、尾帧丢失与 Unicode 分包问题。
- **生命周期**：取消后不重发、完成仅回调一次、每个请求独立状态；空流回退共享超时预算。
- **协议与鉴权**：完整端点自动选择请求格式；保留代理路径与 query；修复 Gemini 官方 API Key 头和 AWS 签名载荷序列化。
- **原生接入**：支持 Claude Messages 和 Gemini Native 流式；保留 OpenAI Chat/Responses 与 AWS Converse。
- **明确失败**：截断、拒绝、服务端错误与 Responses/Claude 流提前结束不再被当作成功。
- **显示与维护**：保留 Markdown/空行/缩进；拆分运行模块、增加无依赖回归测试、确定性打包与 CI。

## 安装与配置

1. 下载仓库中的 [标准安装包](Bob-DeepThink-Free-ChatGPT-Gemini-Claude.bobplugin)，双击安装到 Bob。
2. 已使用旧 identifier `io.github.gravitypoet.ai-vip-0-token-plan` 的用户选 [legacy 安装包](Bob-DeepThink-Free-ChatGPT-Gemini-Claude-legacy-id.bobplugin)。两者功能相同，升级请选择与原来一致的包。
3. Bob → 偏好设置 → 服务 → 文本翻译，选择本插件，填写接口地址、API Key、模型和协议。
4. 点击 **验证**，检查所选模型的真实翻译请求；之后用翻译浮窗验证实际结果。

### 获取和选择模型

新用户只需安装一个 `.bobplugin`。常用模型直接在 Bob 设置中的“模型”下拉选择。

更多模型可在 Bob 的输入翻译浮窗中输入 `/models` 查询，或输入 `/models deepseek`、`/models gpt` 等进行筛选。目录直接由本插件请求当前供应商，显示模型 ID 和已核实的思考档位，不调用生成接口、不读取其他服务的配置。

复制需要的模型 ID，在本服务的“模型”选择“自定义模型”，粘贴到“自定义模型”并保存。目录可见不等于账号已有调用权限。供应商未开放目录时会明确报错，已有模型设置保持原值。

**宿主限制**：Bob 第三方设置当前只提供固定下拉和输入框，实时目录不能直接变成设置中的动态下拉，也不能自动回填 `$option`。因此这里提供原生预设选择与实时目录查询，不声称已实现实时列表一键回填。[档位、协议核查与限制](docs/protocols.md)

| 服务 | 协议 |
| --- | --- |
| OpenAI / CPA / Sub2API / 兼容网关 | Chat Completions、Responses |
| Google Gemini | Gemini Interactions、generateContent、Google OpenAI 兼容 |
| Anthropic Claude | Messages、经兼容网关的 Chat/Responses |
| AWS Bedrock | Converse / ConverseStream、OpenAI 兼容、Mantle Claude Messages；API Key 或 IAM SigV4 |

[完整配置与排错](docs/quickstart.md) · [架构、验证与发布说明](docs/architecture.md) · [已发布版本](https://github.com/GravityPoet/Bob-DeepThink-Free-ChatGPT-Gemini-Claude/releases)

**更新状态**：当前公开版本为 0.3.3；标准版与 legacy 版公开更新源已指向 Release `v0.3.3`。AWS IAM 专用包需要手动安装更新。

## 开发

Node.js 20+、Python 3.9+；无需 `npm install`。

```bash
npm run check
npm test
npm run build
npm run verify
```

`plugin/main.js` 只保留 Bob 入口；`plugin/lib/` 按配置、协议、流式、签名与结果分工。构建时递归打包全部模块，`--check` 确保安装包对应当前源码。运行环境仍是 Bob JavaScriptCore，不依赖 Node 或浏览器 API。

## English

Version 0.3.1 aligns ordinary Fireworks DeepSeek V4.1 Flash 1017 translations with Bob's short native prompt and defaults that path to `temperature: 0` when the field is blank. The default output limit remains omitted, and explicit user temperatures are preserved. A local same-key A/B measured median first visible output at about 1.47 seconds after the change versus 1.91 seconds before it.

The 0.3.2 review fixes are included in the public 0.3.3 release. They add GPT-6.1 Terra and GPT-6 Luna presets and prefixed-model reasoning detection, supply the required default `max_tokens: 4096` for Claude Messages, leave Gemini 2.5's default output cap to the provider, and reject malformed timeout or custom output-limit values before sending a request.

Version 0.3.3 preserves meaningful visual rows for plain menus, labels and chats when Bob's source text is equivalent after whitespace normalization. On Bob 1.21+, safely verified row results use the `lines` content format with a newline-delimited string; Markdown, code, blank lines, reasoning and in-progress streams keep their existing fallback formats.

Version 0.3.0 removes generated UI HTML wrappers from OCR/translation boundaries, including `<button>` labels returned by OpenDocRouter. Source HTML, code, Markdown, Unicode symbols and streaming frames remain protected. Version 0.2.4 added an optional translation temperature field to all three packages. Leave it blank to use the upstream default, or enter a number (including zero) when supported. See [compatibility rules](docs/protocols.md#翻译温度).

Version 0.2.7 adds a compact CPA prompt path for faster first visible output.

Version 0.2.3 ships as a single `.bobplugin`, with no companion app. Choose a preset in Bob's native model menu, or enter `/models` in the input translation window to fetch the current provider's catalog. Add a keyword, such as `/models gpt`, to filter it. Copy an ID into the existing custom-model setting. The directory uses only the current service's credentials and performs model-list GET requests. Bob's public plugin settings API cannot populate a live dropdown or write back options; one-click live selection is not claimed. Catalog visibility does not guarantee inference access.

Reasoning now includes model-specific minimal, xhigh, max and explicit off mappings. Protocol maintenance adds stable Gemini Interactions, the Claude `2026-10-21` API version with classic Bedrock compatibility, and binary AWS ConverseStream support. See [verified protocol rules and limitations](docs/protocols.md).

The `{ result: ... }` streaming callback envelope is fixed. Markdown inputs use Bob's `originalText` to retain headings, emphasis and indentation; ordinary prose keeps Bob's preprocessing. Inline code and fenced blocks are protected and restored locally. The supplied gradient lightning design is enlarged on an opaque white backplate. The original plugin name and existing service settings are preserved during installation.

Version 0.2.2 restricts legacy thinking-wrapper handling to response prefixes, preserves literal tags inside source documents and code, protects source `<think>` / `<reasoning>` markup across upstream APIs, and restores it locally. Partial wrappers and protection markers do not appear in streaming output, and empty frames are suppressed. Missing protected markup is reported as an API error. The original plugin name and service settings are preserved.

Version 0.2.1 keeps the original plugin name and identity, reduces regular settings from 14 to 10, and moves IAM/STS credentials into an optional AWS IAM plugin. AWS API keys still work in the regular plugin. Install the IAM package only when needed, then add its service in Bob. Existing IAM users should retain their old setup until the dedicated service is configured; credentials are not automatically migrated. Bob's public settings schema has no conditional visibility or collapsible sections. AWS signing code loads only for SigV4 requests.

A free, multi-protocol AI translation plugin for Bob. Connect OpenAI-compatible gateways, native Gemini, native Claude Messages and AWS Bedrock. API accounts, access, quotas and charges are supplied by your provider; the plugin does not include free API credits.

Version 0.2.0 fixes missing/repeated streaming characters, incomplete frames, Unicode boundaries, duplicate callbacks, cancellation retries, endpoint/body mismatches and AWS payload serialization. It adds native Gemini/Claude streaming, Markdown output, explicit truncation and interruption errors, modular runtime code, regression tests and reproducible packages.

Download the standard archive above, or the legacy archive matching your installed identifier. Upgrade without removing your existing services. Configure your endpoint, key, protocol and model, then use **Validate** to perform a small real translation. Validation may incur API charges. See the [quick start](docs/quickstart.md) and [architecture](docs/architecture.md).

Development builds use English for Chinese input and Simplified Chinese for other input in auto mode. A distinct manually selected target still takes precedence. CPA short lists retain verified row boundaries without an extra translation call. Direct-install archives may be newer than the published v0.3.3 update feeds. AWS IAM is installed manually. Build and CI do not publish releases.

## 许可 / License

[MIT](LICENSE)
