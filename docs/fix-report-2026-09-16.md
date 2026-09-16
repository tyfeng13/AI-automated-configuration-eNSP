# enspMCP 修复报告

> 修复日期：2026-09-16
> 依据：`docs/code-review-2026-09-16.md`（28 项问题）
> 修复前备份：`.workbuddy-ai/backup-20260916-1845/`（46 个文件）
> 修复脚本存档：`.workbuddy-ai/fix/fixA.py` ~ `fixI.py`

---

## 一、结论摘要

- 原评估报告的 **28 项问题全部处理**：27 项已修复，1 项（许可证选型）保留为作者决策。
- 修复过程中**新发现 2 个此前被掩盖的缺陷**，均已修复。其中一项影响 **21 个模板**（超过模板总数的一半）。
- 新增自动化测试 **118 项断言**（`tests/render.test.mjs` 61 项 + `tests/device-utils.test.mjs` 30 项
  + `tests/mcp.test.mjs` 27 项），全部通过。
- 关键修复后的行为变化：原先"渲染为空却报告配置完成"、"单行嵌套模板语法被下发到设备"、"缺参数时下发残缺命令"这三类静默错误，现在都会**明确报错并中止下发**。

---

## 二、修复清单

### 阻断级（P0）

| 编号 | 问题 | 修复方式 |
|---|---|---|
| P0-1 | `templates/ac_network.md` 首行被 JetBrains IDE 的数据库连接注释污染，frontmatter 匹配失败，`configure_ac_network` 工具完全失效 | 删除首行；模板加载改为逐文件容错并输出加载汇总 |
| P0-2 | `templates/ac_ap.md:97` 的单行嵌套条件块会把 `{{#eq}}`/`{{else}}` 原样下发到设备 | 模板拆分为多行；渲染器改为递归解析行内块，从机制上杜绝语法泄漏，并增加渲染残留自检 |
| P0-3 | `fromTemplate` 不检查 `runCommands` 的失败标志，配置中途失败仍报告"完成" | 补上 `res.ok` 检查，失败时返回错误并说明后续命令未执行 |
| P0-4 | `validateTmpl` 对单行 `{{#eq}}...{{/eq}}` 直接跳过，块内参数漏检，渲染出残缺命令（如 `port trunk allow-pass vlan `） | 校验与渲染共用同一套解析逻辑；变量替换改为严格模式，缺参数即抛错 |

### 高优先级（P1）

| 编号 | 问题 | 修复方式 |
|---|---|---|
| P1-5 | `render` 的 `{{else}}` 在嵌套场景下会翻转外层跳过状态，输出本应跳过的内容 | 重写为"所有条件块一律入栈"的统一状态机，`else` 始终配对正确的层 |
| P1-6 | 工作区缺失 `package.json` / `package-lock.json`（git 中仍有，属被误删） | `git restore` 恢复，并补充 `name` / `version` / `engines` / `scripts.test` |
| P1-7 | `connect_device` 声明了 `username` / `password` 却从未读取 | 参数真正生效（优先于环境变量）；`login` 增加认证失败检测，不再把错误信息当提示符返回 |
| P1-8 | `cidrToIpMask` 无校验（`garbage` 静默通过、`/33` 抛 RangeError），且模板与工具的参数格式约定冲突 | 增加 IPv4 与掩码位校验、支持 CIDR 与"IP 掩码"两种输入；统一模板与工具的格式说明 |
| P1-9 | `export_config` 可写入任意路径 | 增加 `exports/` 目录白名单校验 |
| P1-10 | `reset_device` 默认清空并重启、无备份、无确认 | `reboot` 默认改为 `false`；必须显式传 `confirm: true`；执行前自动备份配置，备份失败即中止 |

### 中优先级（P2）

| 编号 | 问题 | 修复方式 |
|---|---|---|
| P2-11 | 设备类型按主机名首字母猜测（USG/AC 被误判为 switch） | 删除该字段，改为报告可验证的事实：是否取得提示符、是否需要认证 |
| P2-12 | 端口扫描范围无校验（`1-65535` 会构造 65535 个任务，非法输入静默返回空） | 增加格式、范围与数量上限（200）校验 |
| P2-13 | "读取超时"被归类为可恢复错误；`classifyError` 与 `hasRealError` 两套判定标准并存 | 移除该分类；两套标准合并为 `classifyCommandOutput` |
| P2-14 | 命令发送前不清缓冲，残留提示符可能被误判 | `Telnet.write` 发送前清空缓冲区 |
| P2-15 | 所有命令被强制在 system-view 下执行；`save` 的交互序列硬编码为 `['Y','','Y']` | 按命令类型判断所需视图；交互式命令改为"读提示 → 应答 → 再读"的状态机，并处理文件名询问 |
| P2-16 | `configure_ac_wlan` 与 `add_ap` 重复约 40 行；交换机端口配置发生在参数校验之前 | 抽出 `addApCore` 供三处复用；全部参数校验前置到任何副作用之前 |
| P2-17 | `configure_ac_network` 硬编码默认值，与模板默认值漂移（`uplink_interface` 出现带空格/不带空格两种写法） | 默认值改为只从模板 frontmatter 读取（单一数据源） |
| P2-18 | 模板加载是单点失败；`_index.md` 每次启动产生 stderr 噪音 | 逐文件 `try/catch`；跳过 `_` 前缀文件；输出加载汇总 |
| P2-19 | frontmatter 默认值解析会被逗号截断 | 改进正则，引号包裹的值整体提取 |
| P2-20 | `waitAp` 与 `show_ap_status` 对同一字段判定标准不一致 | 抽出 `parseApState` / `isApOnline` 共用，去除固定列偏移依赖 |

### 卫生项（P3）

| 编号 | 问题 | 修复方式 |
|---|---|---|
| P3-21 | `{{confirm}}` 是死代码（全库零使用） | 删除相关处理 |
| P3-22 | 服务返回文本混用 emoji | 改为 `[警告]` / `[错误]` / `[完成]` 文本前缀 |
| P3-23 | `ensp_run_tmp.mjs` 依赖调用者的当前目录 | 改为以脚本自身目录定位服务文件 |
| P3-24 | 无操作审计日志 | 新增 `logs/ops-YYYY-MM-DD.log`，记录写操作的参数、耗时与返回摘要；日志写入失败不影响主流程 |
| P3-25 | 许可证为 CC0 1.0 | **未修改**（见第七节） |
| P3-26 | README 信息量不足 | 补全工具清单、模板清单、安全须知、故障排查、目录结构 |
| P3-27 | replace('.md','') 只替换首次匹配 | 改为正则 /\.md$/ |
| P3-28 | `templates/_index.md` 有重复行 | 删除 |

---

## 三、修复过程中新发现的两个缺陷

这两项均**不在原评估报告的 28 项之内**，是在修复过程中、随着静默错误被显式化才暴露出来的。

### 缺陷 A：`configure_ac_wlan` 从未真正下发过无线配置

**现象**：修复 P0-3 之后，调用该工具返回
`模板 ac_wlan 在当前参数组合下未产生任何配置命令，请检查 config_type 与参数是否匹配`。

**根因**：`templates/ac_wlan.md` 的**全部正文**都在 `{{#eq config_type "..."}}` 分支内
（basic / load-balance / sticky / band-steer / wids / rate-limit / wmm），
但 `configure_ac_wlan` 既未在 `inputSchema` 中声明 `config_type`，也未在调用时传入。

**影响**：该工具的渲染结果恒为空。由于原实现没有检查空渲染结果，它会把"什么都没做"报告为
"AC 无线业务配置完成"——用户会以为无线已配好。这是本次修复中危害最大的一处。

**修复**：`merged` 中传入 `config_type: args.config_type || 'basic'`，并在 schema 中声明该参数
（枚举 7 个取值，默认 `basic`）。其他分支可通过 `configure_from_template` 调用。

### 缺陷 B：frontmatter 参数块内的注释行会终止解析

**现象**：修复 A 之后，调用返回
`参数错误: 缺少必填参数: auth_mode, ap_group, ssid_profile_name, security_profile_name, vap_profile_name`，
而这些参数在 `ac_wlan.md` 的 frontmatter 中**都定义了默认值**。

**根因**：模板加载循环里，任何"既不是 `key: {...}` 参数行、也不是 `description/enum/type` 续行"的
非空行都会把 `inParams` 置为 `false`。frontmatter 中的分组注释（如 `# AP Auth`）正好命中这个分支，
导致**其后所有参数的默认值都不再被提取**。

**影响范围**：扫描发现 **21 个模板**（37 个中的 21 个）的 frontmatter 参数块内含注释，
包括 `vlan.md`、`stp.md`、`ac_ap.md`、`ar_full.md`、`switch_mgmt.md`、`fw_ipsec.md` 等常用模板。
这些模板的参数默认值此前全部失效，表现为调用时必须手工补全每一个参数，否则报"缺少必填参数"。

**修复**：解析循环中跳过 `#` 开头的行。

---

## 四、关键修复详解

### 4.1 渲染器改为递归解析（对应 P0-2、P1-5）

**原实现的两个问题**：
1. 单行 `{{#if}}` 用 `(.*)` 贪婪捕获内容后只替换 `{{word}}`，内层的 `{{#eq}}`/`{{else}}`/`{{/eq}}` 不被匹配而原样保留 → 直接下发到设备。
2. 跳过状态下条件块不入栈，但 `{{else}}` 仍翻转栈顶 → 反转外层的跳过状态，输出本应被跳过的内容。

**新实现**分三种情况处理：
- **独占一行的标签行** → 栈操作（多行块）
- **块起始标签带尾部内容且同行未闭合** → 入栈 + 递归渲染尾部（`ac_management.md:32` 采用此写法）
- **其余行** → `renderInline` 递归解析行内块，支持任意层嵌套

**为什么不能简单地"把行内块按行展开"**：模板中存在必须保持单行的命令拼接，例如

```
snmp-agent target-host trap address udp-domain {{trap_target}} udp-port {{trap_port}}{{#if trap_security_name}} params securityname {{trap_security_name}}{{/if}}{{#eq trap_security_level "privacy"}} privacy{{/eq}}
```

按行展开会把它拆成 3 条独立命令下发。全库共 **201 处**行内自闭合块，必须保持单行语义。
这一风险在实现过程中通过扫描模板发现，并已纳入回归测试（用例"行内拼接保持单行"）。

### 4.2 模板引擎的一致性（对应 P0-4）

`render` 与 `validateTmpl` 现在共用同一套解析逻辑，因此
**"校验通过"必然等价于"渲染不抛错"**。原先是两个各约 50 行、需手工同步的解析器，已经出现不一致。

### 4.3 严格模式与结构自检

- 变量替换改为严格模式：参数为 `undefined` / `null` 时抛错，不再静默替换为空串。
- 新增块配对自检：渲染结束时若块栈不平衡，抛"模板条件块未闭合"。
- 新增渲染残留自检：结果中若出现 `{{` 或 `}}`，中止下发并报错。

这三道防线共同保证：**模板语法不可能再被下发到设备**。

---

## 五、验证方法与结果

### 5.1 验证脚本

| 脚本 | 断言数 | 覆盖范围 |
|---|---|---|
| `tests/render.test.mjs` | 61 | 渲染器行为、参数校验、37 个模板的结构体检 |
| `tests/device-utils.test.mjs` | 30 | `cidrToIpMask` / `ipToOption43Hex` / `parseApState` / `isApOnline`，用例取自真机输出 |
| `tests/mcp.test.mjs` | 27 | 启动真实服务，经 stdio JSON-RPC 调用各工具 |

运行方式：

```bash
npm test
```

### 5.2 关键验证用例（对应原报告中的每个阻断级缺陷）

| 用例 | 修复前 | 修复后 |
|---|---|---|
| 单行嵌套 `{{#if channel}}{{#eq channel "auto"}}...{{/eq}}{{/if}}`，channel="auto" | 输出 `{{#eq channel "auto"}}  calibrate auto-channel-select  channel auto{{/eq}}` | 输出 `  calibrate auto-channel-select` |
| `eth_trunk` 模板缺 `allow_vlans` | 校验通过，渲染出 ` port trunk allow-pass vlan ` | 抛出"缺少必填参数: allow_vlans" |
| 外层 `{{#eq}}` 不匹配 + 内层 `{{#if}}{{else}}` | 输出 `["inner-false","after-block"]`（错误） | 输出 `["after-block"]`（正确） |
| 行内拼接的 SNMP 命令 | — | 保持为单条命令 |
| `ac_network` 模板加载 | 被跳过，工具报"模板未找到" | 成功加载，37 个模板全部就绪 |
| `reset_device` 不传 `confirm` | 直接清空配置 | 返回"[已阻止]..." |
| `export_config` 传 `../../evil.txt` | 覆盖任意文件 | 返回路径越界错误 |
| `cidrToIpMask('garbage')` | 返回 `garbage 255.255.255.0` | 抛出"IP 地址格式不正确" |

### 5.3 验证结果

```
tests/render.test.mjs        61 通过, 0 失败
tests/device-utils.test.mjs  30 通过, 0 失败
tests/mcp.test.mjs           27 通过, 0 失败
合计                         118 通过, 0 失败
服务启动 stderr              [模板加载] 成功加载 37 个模板
模板结构体检                 37 个模板, 0 个结构异常
文件编码                     53 个已跟踪文件全部为合法 UTF-8
文件行尾                     53 个已跟踪文件全部为 LF，无 CRLF 残留
```

### 5.4 尚未验证的部分

以下需要真实 eNSP 环境，本次无法覆盖，建议联调时重点确认：

1. ~~**`display ap all` 的实际输出格式**~~ —— **已用真机输出补测**。样本取自
   AC6005 V200R007C10SPC300 的 `display ap all`，收录于 `tests/device-utils.test.mjs`；
   `parseApState` 改为按 ID 列定位，并兼容 `nor` / `normal` / `idle` 等状态词。
2. **`save` / `reboot` 的交互序列** —— 已改为状态机式应答，但不同 VRP 版本的提示文本可能不同，
   需在真机上确认能正常走完。
3. **`configure_ac_wlan` 的 basic 分支** —— 已验证能渲染出命令，但未在真实 AC 上下发。
4. **`auto_add_ap` 的 MAC 提取正则** —— 需用真实 `display unauthorized-ap record` 输出验证。

---

## 六、变更文件清单

| 文件 | 变更 |
|---|---|
| `ensp-mcp-server.js` | 974 行变更（修复 27 项问题 + 新增审计日志、递归渲染器） |
| `README.md` | 151 行变更（补全工具清单、模板清单、安全须知、故障排查） |
| `package.json` | 12 行变更（恢复 + 补充元信息与 `scripts.test`） |
| `templates/ac_network.md` | 删除 IDE 注释污染首行；参数默认值与格式统一 |
| `templates/ac_ap.md` | 拆分单行嵌套条件块 |
| `templates/_index.md` | 删除重复行 |
| `.gitignore` | 增加 `logs/` |
| `.gitattributes` | **新增**，统一 LF 行尾 |
| `tests/render.test.mjs` | **新增**，61 项断言 |
| `tests/device-utils.test.mjs` | **新增**，30 项断言（用例取自 AC6005 / S5700 / AR2220 / AP2050DN 真机输出） |
| `tests/mcp.test.mjs` | **新增**，27 项断言 |
| `docs/fix-report-2026-09-16.md` | **新增**，本文件 |
| `docs/code-review-2026-09-16.md` | **新增**，评估报告 |

另外统一了 `ensp-mcp-server.js` 的行尾：原文件为混合状态（902 处 CRLF + 62 处 LF），
现已全部统一为 LF，并通过 `.gitattributes` 固定，避免 Windows 下 git 反复改写。

---

## 七、未修复项与遗留风险

### 7.1 未修复：许可证选型（P3-25）

`LICENSE` 仍为 CC0 1.0 Universal。CC0 面向数据/文档设计，对软件**不提供专利授权与担保条款**，
商业使用存在法律不确定性。建议改用 MIT 或 Apache-2.0，但**更改许可证涉及版权归属，属作者决策**，
未代为修改。

### 7.2 遗留风险

1. **硬编码延时未全面重构**（P2-14 仅做了缓冲清理）。文件中仍有 40 余处
   `setTimeout(300/400/500/600)`。当前实现下这些延时只影响"输出是否已到达缓冲区"，
   正确性由提示符轮询保证；但在高负载环境下会增加误判概率。彻底改造需要统一的
   `execCmd(t, cmd, {timeout})` 入口，建议后续单独进行。
2. **`batch_configure` 仍为串行执行**。对多设备批量配置时逐个等待，设备数量多时耗时较长。
   改造为受控并发需要重新评估设备锁的粒度。
3. **未在真实设备上验证**（见 5.4）。

---

## 八、回退方法

> **修订（2026-09-16）**：本报告完成后，全部修复已提交为 `52bea8f`。
> 因此原文的"方式一 `git checkout --`"**已不再指向修复前状态**——它现在只会回到
> `52bea8f`（即修复后）。请改用下面的方式。

如需回到修复前的状态：

```bash
# 方式一：回滚提交（保留历史，推荐）
git revert 52bea8f

# 方式二：丢弃提交（改写本地历史，仅在未推送时可用）
git reset --hard d65f601

# 方式三：从完整备份恢复（含所有文件，与 git 历史无关）
cp -r .workbuddy-ai/backup-20260916-1845/* .
```

修复过程的每一步都记录在 `.workbuddy-ai/fix/fixA.py` ~ `fixI.py` 中，可逐项查阅具体改动。
