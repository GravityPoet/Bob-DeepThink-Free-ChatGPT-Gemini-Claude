# Bob-DeepThink Release SOP

## 项目

- 仓库：`https://github.com/GravityPoet/Bob-DeepThink-Free-ChatGPT-Gemini-Claude`
- 发布分支：`main`
- 包类型：无依赖 Bob `.bobplugin`，标准版、legacy 版、AWS IAM 专用版
- 适用范围：仅发布 Bob JavaScriptCore 插件；没有独立 `.app`、DMG 或其他平台安装器，原生 App 签名与 TCC 身份门禁不适用。
- 依赖：无 `package-lock.json`，不执行 `npm ci`；使用已安装的 Node.js 20+ 与 Python 3.9+
- 自动更新：标准版使用 `appcast.json`，legacy 版使用 `appcast-legacy.json`；AWS IAM 专用包没有自动更新源

## 版本与产物

- 版本来源：`package.json` 与 `plugin/info.json`，两者必须一致
- 标签：`v<version>`，使用 annotated tag
- 构建：`npm run build`，确定性输出到仓库根目录
- 产物：`Bob-DeepThink-Free-ChatGPT-Gemini-Claude.bobplugin`、`Bob-DeepThink-Free-ChatGPT-Gemini-Claude-legacy-id.bobplugin`、`DeepThink-AWS-IAM.bobplugin`
- 校验清单：`SHA256SUMS`，列出上述三个包的文件名（不含目录），作为第四个 Release 资产。在对应下载目录运行 `shasum -a 256 -c SHA256SUMS`。
- 更新源：发布对应 Release 后，顶部版本的 URL、SHA-256、identifier 和版本说明必须与资产一致

## 发布前验证

若 `git branch -vv` 报告无效的重复本地引用，先核实 `refs/heads/main` 与远端的准确 SHA，在全新目录以 `git clone --single-branch --branch main --no-tags` 隔离构建，不移动或删除异常引用。上一版标签用显式 refspec 获取。只接受用已核对提交重建、与该提交中同名文件逐字节一致的安装包，不依赖 Downloads 中的历史副本。原目录同步失败不代表远端发布失败；先按下方记录区分引用错误与对象缺失，不重复发布。

```bash
cd <repo-root>
npm run verify
npm run build
swift tests/jscore-smoke.swift plugin
python3 -m json.tool appcast.json >/dev/null
python3 -m json.tool appcast-legacy.json >/dev/null
```

`npm run verify` 必须通过语法检查、全量 Node 测试和 `scripts/build.py --check`。构建后应保持包字节不变，否则重新执行受影响验收。Bob 实机验收应覆盖普通翻译、`/models`、流式中途回调和 Markdown/代码格式；构建与测试不替代实机验收。相同运行时代码、设置与包 SHA 的已通过证据可以复用。发布候选的 GitHub Actions `verify`、`jscore` 均须 completed/success。

0.2.8 的文本围栏回显修复验收需覆盖 `text/plain` 单行和多行围栏、真正代码块原样保护；0.2.5 的 CPA 优化验收需覆盖精简提示、同一模型/端点的首字节对比、流式中途回调、格式保护和非 CPA 提示不变。当前本地验收为 158 项 Node 测试；同一有效 CPA 凭据的三轮首字节约 2.48–3.72 秒，实测不包含 Bob UI 绘制。

## 发布步骤

```bash
git status --short --branch
git tag -a v<version> -m "Release v<version>"
git push origin v<version>
gh release create v<version> \
  Bob-DeepThink-Free-ChatGPT-Gemini-Claude.bobplugin \
  Bob-DeepThink-Free-ChatGPT-Gemini-Claude-legacy-id.bobplugin \
  DeepThink-AWS-IAM.bobplugin \
  SHA256SUMS --draft --verify-tag --target <candidate-sha> \
  --title "Bob-DeepThink v<version>" --notes-file <notes>
# 核对候选 CI、草稿正文、四个资产的名称/大小/digest 后发布。
gh release edit v<version> --draft=false --prerelease=false --latest
# 公开下载、SHA-256 与 latest 验证通过后，最后激活默认分支上的更新源。
# 确认当前 HEAD 是已验收的发布提交、远端 main 仍在预检基线，且可快进。
git push origin HEAD:main
# 按实际提交观察主分支 CI；再用返回的 run ID 查验两项作业。
gh api --method GET repos/GravityPoet/Bob-DeepThink-Free-ChatGPT-Gemini-Claude/actions/runs -f branch=main -f head_sha="$(git rev-parse HEAD)" --jq '.workflow_runs[] | [.id,.head_sha,.conclusion]'
```

发布提交包含 README、两个 appcast 与本 SOP；先只推送该提交的标签，默认分支暂时保留旧更新源。新 Release 资产上线并通过公开下载校验后再推 `main`，避免更新源提前指向不可下载的版本。首次外部写入前再次核对远端 main SHA、同名 tag 与 Release，遇到并发变化先审计现状。

发布说明必须有完整中文与英文段落，覆盖本版本各项独立客户收益、三个包的安装选择和温度限制。用文件传给 `--notes-file`，发布后回读正文与本地文件逐字核对。

发布资产的 SHA-256 必须记录并与 appcast、GitHub digest 和三个包的公开下载校验一致。草稿使用已认证的 Release 列表/ID 读取，不用公开下载地址判断是否上传成功。发布后核对精确 tag、`releases/latest`、`draft=false`、`prerelease=false`、四个资产及 tag 指向的候选 SHA；最后回读公开的两个 appcast 并核对顶部版本、identifier、URL 和 SHA-256。下载放在独立工作目录，不使用删除型 trap。

更新源校验的输入直接来自标准版、legacy 版安装包内 `info.json` 的 `appcast` 字段，允许正常 HTTP 重定向，按最终 JSON 内容验证；不要手工猜测 raw 域名或把 URL 字面相等当成有效性依据。公开资产可使用系统 curl：`--location --fail --connect-timeout 10 --max-time 30 --retry 1 --retry-delay 1 --retry-all-errors --retry-max-time 35`，指定隔离输出文件，下载后必须校验大小、SHA-256、ZIP、版本与 identifier。不要输出 CDN 重定向中的临时签名 URL。

## 回滚与熔断

- tag 推送前：恢复 appcast/README/SOP 的提交，删除未发布的本地 tag。
- tag 推送后：保留 tag；如资产或说明有误，编辑 Release 或标记说明，不能覆盖历史 tag。
- Release 发布后：可撤回或编辑 Release 资产；已被 Bob 下载的包无法远程撤回，修复必须递增版本。
- 若新 Release 已发布但公开下载或摘要验证失败，保持默认分支旧 appcast，不激活更新源。若更新源已激活，可用普通修复提交恢复上一条已验证的版本入口；不移动既有 tag，不 force push。仓库若开启 Release 不可变性，则保留已发布资产并另发递增版本。
- 若版本、identifier、SHA、产物内容或 CI 结果不一致，停止发布，不创建 Release。
- 不使用 force push，不删除历史 Release，不上传凭据或配置文件。

## 本次失败记录

| 日期 | 版本 | 命令/信号 | 原因 | 修复 |
| --- | --- | --- | --- | --- |
| 2026-12-20 | 0.3.6 | `gh api repos/GravityPoet/Bob-DeepThink-Free-ChatGPT-Gemini-Claude/actions/runs -f head_sha="$tip" -f per_page=10` → `gh: Not Found (HTTP 404)` | 附加字段使 gh 将读请求默认切换为 POST | 用上方显式 GET 查回原文档提交的 run `50517844204`，按 SHA 验证两项作业均成功；不重发发布操作。 |
| 2026-12-20 | 0.3.6 | `git fetch --no-tags origin refs/heads/main:refs/remotes/origin/main refs/tags/v0.3.6:refs/tags/v0.3.6` → `fatal: bad object refs/heads/main 2` | 本地存在无效引用；传输后本地已具备发布对象，但跟踪引用没有更新，远端 Release 与更新源正常 | 不删除异常引用。核对可信隔离克隆与远端 main、标签对象及解引用 SHA；`git rev-list --objects --missing=error` 和 `git cat-file --batch` 比对了全部 657 个可达对象与标签字节。只在完整性、旧 SHA、无改动及可快进均确认后，以 `git update-ref --stdin` 事务创建缺失的本地标签并更新 origin/main，再 `git merge --ff-only origin/main`。不满足条件时停下，不强推、不移动已有标签。 |
| 2026-12-20 | 0.3.6 | `git branch -vv` → `warning: ignoring ref with broken name refs/heads/main 2` | 原工作目录的额外无效引用不是正式 main；`git ls-remote origin refs/heads/main` 与本地 main 指向同一提交 | 使用上面的隔离流程，从远端干净 main 构建和打标。保留原引用，不把警告当作分支变化。 |
| 2026-12-20 | 0.3.6 | `swift tests/jscore-smoke.swift plugin` → `TypeError: service.translate is not a function` | 临时目录的 Foundation 根路径以 `/var` 开头，枚举的文件却以 `/private/var` 开头；按字符数截断生成了错误的模块名 | 测试加载器按枚举深度提取相对路径，显式检查 `lib/service.js`。临时目录和常规目录均通过 23 项检查；插件 JS 和安装包未改。 |
| 2026-10-25 | 0.2.4 | legacy 更新源回读：curl 返回 `(35) LibreSSL SSL_connect: SSL_ERROR_SYSCALL`；网页抓取工具返回 `restricted URL` | curl 的 raw 主机 TLS 连接失败，具体网络根因未定；网页工具另有访问限制，不能用它代表源文件状态 | 保留包内实际 URL，改用 urllib 获取后返回 HTTP 200；两个公开 JSON 全文与仓库 0.2.4 一致，identifier、URL、SHA-256 均匹配公开包。区分传输失败与内容验证失败，不修改客户端地址或放宽 TLS 校验 |
| 2026-10-25 | 0.2.4 | 预发布检查 `assert info['appcast'] == expected_raw_url` 返回 `AssertionError` | 检查器假定使用 `raw.githubusercontent.com`，安装包实际使用可正常重定向的 `github.com/.../raw/main/...`；属于检查假设错误 | 改从包内 `info.json` 直接获取 URL，验证最终 HTTP 200、identifier 与内容；两个真实更新源均通过，不修改已验收的插件包 |
| 2026-10-25 | 0.2.4 | urllib 公开资产下载返回 `RemoteDisconnected: Remote end closed connection without response` | 重定向后的连接被关闭，具体网络根因未定，资产上传状态和 GitHub digest 正常 | 保持旧更新源，改用系统 curl 有界重试；四个公开资产均返回 200 并通过大小和 SHA-256 检查，三个插件另通过 ZIP、版本和 identifier 校验 |
| 2026-10-25 | 0.2.3 | 发布后下载校验命令被本机执行器拒绝：`rm -rf style commands are not permitted` | 临时校验脚本使用了 `rm -rf` trap；发布资产本身没有失败或改变 | 改用隔离 `/tmp` 目录，不在命令中使用递归删除；逐个下载并运行 `shasum -a 256 -c`，再回读公开 appcast |
| 2026-10-25 | 0.2.3 | `gh release view v0.2.3` / tag collision check 返回 not found | 目标 tag 与 Release 尚未创建；这是发布前的预期空状态，不是发布失败 | 确认远端没有同名 tag/Release 后继续创建唯一的 v0.2.3 |
| 2026-10-25 | 0.2.3 | 预检发现 appcast 顶部仍为 0.1.24 | 源码已升级但更新源尚未随 Release 更新 | 发布前生成包 SHA，更新两个 appcast 顶部条目并在发布后下载校验 |
| 2026-10-25 | 0.2.5 | CPA 速度对比初次误判为 Key 不同 | Bob plist 对不同服务的安全字段采用不同存储编码，原始长度/哈希不能比较；截图确认明文相同 | 不再比较存储编码；用同一有效凭据、端点、模型和短文本做 A/B，按请求体、首字节和完成时间归因 |
| 2026-11-19 | 0.3.1 | 新增 Fireworks 回归测试首次断言失败：`/~~~Hello~~~/` 未匹配 | 官方兼容模板在原文前后保留换行，测试断言漏掉了换行，不是运行时代码失败 | 改为匹配 `~~~\\nHello\\n~~~`，再运行完整 Node、JavaScriptCore 和确定性打包检查 |
| 2026-11-19 | 0.3.1 | 首次公开包验收脚本把 AWS identifier 判为失败：`io.github.bobdeepthink.awsiam` 未在白名单 | 验证脚本沿用了标准/legacy 两个 identifier，遗漏了 AWS 专用包的真实 identifier；三包下载、SHA 和 ZIP 均正常 | 从包内 `info.json` 读取并分别核对三种真实 identifier，所有断言使用 `set -e`，避免局部失败后输出假成功 |

## 0.3.6 发布范围与门禁

- 运行代码及三包基线 `5d1cee7b7bc034aba604e5056bcbbb824aa2d73a`。核对自动方向、回显、CPA 行标记与重复项、模型切换、流式完整性、Markdown、代码及 `/models`。Bob 1.22 的合成图片及中、日、法文普通翻译沿用同版实测；`/models`、格式保护、异常回显与分包边界本次用离线测试验证，不增加线上推理或读取密钥。
- 同一提交固定两条更新源和说明，先只推 annotated tag；等标签对应的 `verify` 与 `jscore` 都成功，再创建并核验草稿。公开下载及校验通过后才快进 `main`。确认 3 个安装包与上述运行代码基线完全一致；不能凭版本号推定字节一致。

### 2026-12-20 发布结果

- `v0.3.6` → `67167dd12d54317fd74feb5c9fb714a8fb13204c`，标签 CI `50516878728` 与主分支 CI `50517361336` 的 `verify`、`jscore` 均成功。200 项 Node、23 项 JavaScriptCore；运行代码和三包与基线一致。
- [Release 489291177](https://github.com/GravityPoet/Bob-DeepThink-Free-ChatGPT-Gemini-Claude/releases/tag/v0.3.6) 已核对 latest、正式状态、双语正文，三包及 `SHA256SUMS` 均公开回下载并逐字节、摘要与 ZIP 校验。按旧标准和 legacy 包各自的 `appcast` 回读公开 JSON，版本、标识、最低 Bob 版本、URL 及 SHA256 均通过。AWS IAM 仍手动更新。后续文档提交不移动发布标签。

## 0.2.8 发布记录

- 候选提交：`6c09685f92cf688cb36bbafa348dc8376e08a011`；tag：`v0.2.8`。
- 草稿创建时 GitHub 先返回临时 `untagged-*` 地址；发布后正式地址为 `https://github.com/GravityPoet/Bob-DeepThink-Free-ChatGPT-Gemini-Claude/releases/tag/v0.2.8`，已回读 `draft=false`、`prerelease=false`、目标提交和四个资产。
- 标准包、legacy 包、AWS IAM 包及 SHA256 清单的发布 digest 已与本地候选核对；标准与 legacy appcast 顶部已指向 v0.2.8。

## 0.3.0 发布范围与门禁

- 修复 CPA 截图翻译中 OpenDocRouter OCR 的 `<button>Previous</button>` / `<button>Next</button>` 污染；必须同时验证 OCR 层和翻译层，不能只测翻译插件。
- 测试覆盖普通/流式生成 HTML 清理、源文/代码 HTML 保留、OCR UI 包装、OpenDocRouter 表格/坐标和现有 Markdown/think 标签。
- 本轮 0.3.0 发布使用三包确定性构建，标准/legacy appcast 在公开下载校验后激活。

## 0.3.0 发布范围与门禁

- 真实 Bob 日志确认 OCR 输出本身含 `<button>Previous</button> <button>Next</button>`；本版本同时修复 Open-LLM-OCR 的 UI 标签清理和翻译插件的普通文本 HTML 兜底。
- 追加回归覆盖 OCR 普通行 UI 标签、代码围栏字面 HTML、图片描述、布局坐标和翻译插件 CPA HTML 兜底；`npm run verify` 通过 161 个 Node 测试，JavaScriptCore 17 项通过。

## 0.3.0 发布记录

- 候选提交：`3e6e6d7708d3272b35e337c889a50ddf3633a5dd`；tag：`v0.3.0`。
- 发布 Release：`https://github.com/GravityPoet/Bob-DeepThink-Free-ChatGPT-Gemini-Claude/releases/tag/v0.3.0`；`draft=false`、`prerelease=false`、latest 已回读。
- 标准包 SHA256：`85d7b5db0231cb7492f20869ca90115fcba7fdb0bd084d501c3f3286ea98ac2a`；legacy 包：`77a66d9ab7b470aa2e06f41dfffa82204e96a57d3a2c327000da4afa0c4bb01d`；AWS IAM 包：`c7a904e4bd3e068e521050bea91436cfe90d657352af7d5674a3fb812feb4295`。
- 本机 Bob 翻译插件已从 0.2.9 更新到 0.3.0；Open-LLM-OCR 已为 0.6.7。最终 161 个 Node、17 项 JavaScriptCore 和 OCR 侧 120 Node/10 Python/43 JavaScriptCore 检查通过。
- GitHub Release 资产逐个下载校验通过；有一次错误使用了不存在的自定义清单文件名，后续应使用实际上传资产名 `SHA256SUMS`。

## 0.3.1 发布范围与门禁

- Fireworks DeepSeek V4.1 Flash 1017 普通文本采用 Bob 官方 Fireworks 服务的短提示模板；空温度时使用 `temperature: 0`，默认输出上限仍不发送。
- 必须覆盖 Fireworks 请求体回归、显式温度保留、默认无输出上限、全量 Node、JavaScriptCore、三包确定性构建和 Bob 本机安装版本。
- 本机同一 Fireworks Key、模型与短文本 A/B 首个可见译文中位约 1.91 秒降至约 1.47 秒；该实测不包含 Bob UI 绘制，需在最终版本安装后复用同一配置做业务验收。

## 0.3.2 审查候选记录

- 本轮候选修复模型档位识别、Claude Messages 必需输出字段、Gemini 2.5 默认思考预算预检和配置整数校验。
- 候选提交：`36d24c135f5e1812dc9054d557418551d6bb5e2d`；标准包 SHA256：`f8c1fcbab382795bc2485f207789368765e87ad5979f3eca75f022ccc4d7cf22`；legacy 包：`217f72db3bd8a375cad2879417d7b3576faa397d93a835e49c102c08d71d8b59`；AWS IAM 包：`ad309b3195791ff21aa33bf0456d2aec4496d19f60b3090942d48a796b9dac72`。
- 本地验证覆盖 166 个 Node 测试、17 条 JavaScriptCore 路径和三包确定性构建。
- 候选版本尚未创建公开 tag 或 Release，公开 appcast 继续指向 v0.3.1。
- 发布前必须重新生成三包、更新两个 appcast、执行公开下载校验，并在 Bob 中确认 0.3.2 的真实安装版本。

## 0.2.9 候选记录

- 本轮修复范围：普通长文本/多段文本的 Markdown 渲染误判、模型新增粗体标记、符号与 Unicode 保真回归。提示词复杂度与结果渲染格式拆开；源文无粗体时结果层清理 `**...**` / `__...__` 包裹。
- 验证：158 个 Node 测试、17 条 JavaScriptCore 路径；重建三种候选包。新增测试覆盖普通长文本、四段文本、下划线标识符、算术星号、CJK/emoji/短横线、源 Markdown、流式中途帧和上游错误透传。
- 本机真实 CPA 流式合成样例：HTTP 200，首个可见译文约 5.82 秒、30 帧、完整约 9.30 秒；微软 Kimi-K2.6 返回 404 `DeploymentNotFound`，归类为 Azure 部署配置问题。
- 当前只提交并推送候选源码与包，未创建公开 tag / Release，也未改 appcast；公开发布需在候选包安装和客户验收后单独执行。回滚可重新安装已发布的 v0.2.8 包。

## 0.3.3 发布范围与门禁

- 普通菜单、标签和聊天多行文本，仅在 `originalText` 与 Bob 预处理文本去空白后一致、且不是英文软换行时恢复视觉行；内容不一致不替换原文。
- 五行短标签继续使用短提示，但明确保留行、空行、Tab、缩进、重复项和顺序。Markdown、代码、标签、思考和流式中途帧保持既有格式。
- Bob 1.21+ 的安全纯文本逐行结果使用 `content.format: "lines"`，`content.text` 必须是带换行的字符串；行数不符、空行或复杂内容回退 `plain`，不增加请求。
- 本地门禁：177 个 Node 测试、17 项 JavaScriptCore 路径；新旧安装包对照 16 次（流式/缓冲）通过。Bob 1.22.0 已实机安装 0.3.3，20 个文件逐字节一致；未做真实模型质量和 Bob 窗口/剪贴板验收。
- 标准包 SHA256：`81c0d85341b4ed31a4db14f7d6600ab92e111479dc5c69b974f963a683a5bab4`。发布前按最终提交重新生成三包，核对 CI、Release 资产、公开下载和两个 appcast。

## 2026-12-12 发布执行记录

- 预检曾用 zsh 的 `set -- $spec` 拆分两个仓库/标签，因未设置的第二参数触发 `parameter not set`；改为逐仓库显式变量后完成远端 tag/Release 空碰撞检查。预防：发布脚本使用 Bash 数组或显式 `repo`/`tag` 赋值，不依赖 zsh 未引用拆词。
- 远端基线记录首次把仓库名拼进 jq 表达式，`gh api` 返回 `failed to parse jq expression`；改为先用固定 `.object.sha` 读取再由 shell 输出仓库名。预防：不要把未经转义的 shell 变量拼入 jq 程序，优先使用固定字段和外部格式化。
- 发布暂存预检首次用集合写入 JSON 清单，`json.dumps` 返回 `TypeError: Object of type set is not JSON serializable`；改为排序后的列表，并重新执行包 allowlist、ZIP 路径、symlink、疑似密钥和 SHA256 检查。预防：清单落盘前将集合显式规范化为排序列表。
- 公开下载校验首次在父目录执行 `shasum -a 256 -c "$download/ocr/SHA256SUMS"`，因清单只含 basename 而报多个 `No such file or directory`；改为分别 `cd` 到 `ocr`/`translation` 目录后校验。预防：校验清单的工作目录必须与生成清单时一致。
- `gh release view ... --json ...,isLatest,...` 返回 `Unknown JSON field: "isLatest"`；改用支持的 Release 字段，并以 `gh api repos/<repo>/releases/latest` 验证 latest。预防：脚本只使用当前 CLI 明确支持的字段，latest 单独走 REST。
- 首次公开资产 metadata 映射把 AWS 包 identifier 写成 `io.github.bobdeepthink.awsiam`，实际包内为 `io.github.gravitypoet.bobdeepthink.awsiam`，断言失败；改为从最终 ZIP 内 `info.json` 读取并分别核对三个真实 identifier。预防：不手写专用包 identifier，验证器从包内版本源派生期望值。
- 发布后追加 README/SOP 记录时，仓库 `main` 已从带版本 tag 的提交快进到文档提交；因此 `main` 头不再等于发布 tag，但 tag、Release 和包 provenance 仍固定在发布提交。预防：验收必须同时记录 `tag^{} → Release.target_commitish` 与当前 `main`，不把文档后续提交误当成包提交或移动 tag。
- `git diff --name-only v0.3.3 b459c48` 仅有 README 与本 SOP，文档提交的 CI `49016825898` 两项通过。`git status --porcelain` 只作现场检查，不把提交前的临时状态写进发布结论。隔离工作树发布时本地 `main` 可能仍在旧提交，使用已核对的 `HEAD:main`，不强推。
- `gh run list --json jobs` 报 `Unknown JSON field: "jobs"`，列表不提供作业详情；先获取 `databaseId`，再用 `gh run view <id> --json headSha,status,conclusion,jobs` 核对。`python3 -` 同时用标准输入接收 JSON 与脚本导致 `NameError: name 'true' is not defined`；将 `gh release view` 输出存为独立 JSON 文件后再解析。
- 下载前直接 `mkdir "$download/ocr"` 报 `No such file or directory`，原因是上级目录不存在。先创建独立下载根，再创建子目录，使用 `(cd "$download/translation" && shasum -a 256 -c SHA256SUMS)` 校验。`ps ... | awk` 遇 `multibyte conversion failure` 时只对进程过滤使用 `LC_ALL=C`，不输出进程参数。

## 0.3.3 发布完成记录

- 最终提交与 annotated tag：`b45efad3e1b1d12681127425ec25685578aab951` / `v0.3.3`；`main` 已从 `d5c4c9d1423cd3a8391db9f2b60e7ce117040a46` 快进。GitHub Actions run `49010977686` 的 `verify`、`jscore` 均 `completed/success`。
- GitHub Release：<https://github.com/GravityPoet/Bob-DeepThink-Free-ChatGPT-Gemini-Claude/releases/tag/v0.3.3>；已发布且为 latest，包含标准、legacy-id、AWS IAM 三个包和 `SHA256SUMS`。标准包 SHA256：`81c0d85341b4ed31a4db14f7d6600ab92e111479dc5c69b974f963a683a5bab4`；legacy 包 SHA256：`633e91f4b6f37c61746a3abcb8245f2d10923e84f2f6df5d95119f26cc5ab677`。
- 发布后从公开下载地址逐包核对大小、GitHub `sha256:` digest、SHA256、ZIP 完整性、版本 `0.3.3`、三个真实 identifier、路径安全和无 symlink；标准与 legacy 两个公开 appcast 顶部均已核对版本、identifier、Release URL 和 SHA256。
- Bob 1.22.0 实机安装目录已确认 0.3.3，20 个文件与候选标准包逐字节一致；原 0.3.2 回退包和安装前快照保留。未使用真实密钥上传截图，真实模型翻译质量、最终窗口/剪贴板和速度仍不在本轮证据内。
