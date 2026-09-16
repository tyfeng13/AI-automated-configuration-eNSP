# enspMCP

MCP 服务，让 AI 通过 Telnet 直接操作华为 eNSP 模拟器中的网络设备（交换机 / 路由器 / 防火墙 / 无线 AC），
自动下发配置并回读校验。

## 环境要求

- **Node.js >= 20**。本项目使用 ESM 语法，`package.json` 中已声明 `"type": "module"`。

## 部署步骤

1. 下载或克隆本项目到本地任意文件夹
2. 打开终端进入项目目录，安装依赖
   ```bash
   npm install
   ```
3. 在任意 AI 客户端的 MCP 配置文件中添加下面的配置

> **注意：务必把 args 里面的路径修改为你本机项目的真实路径**

```json
"mcpServers": {
  "ensp": {
    "type": "stdio",
    "command": "node",
    "args": ["你的本地路径/ensp-mcp-server.js"],
    "env": {
      "ENSP_USERNAME": "你的设备用户名",
      "ENSP_PASSWORD": "你的设备密码"
    }
  }
}
```

`ENSP_USERNAME` / `ENSP_PASSWORD` 用于设备开启认证时自动登录。也可以在调用 `connect_device` 时
通过 `username` / `password` 参数单独指定，**参数优先于环境变量**。

## 工具清单（16 个）

### 会话管理

| 工具 | 说明 |
|------|------|
| `discover_devices` | 扫描本地 Telnet 端口（默认 2000-2100，单次上限 200 个），返回端口、提示符、是否需要认证 |
| `connect_device` | 连接设备并保持会话 |
| `disconnect_device` | 断开与指定设备的连接 |
| `list_connected_devices` | 列出当前所有已连接的设备及提示符 |
| `send_command` | 向已连接设备发送单条命令并返回输出 |
| `configure_device` | 批量下发配置命令，自动识别系统视图、自动应答交互提示 |

### 配置下发

| 工具 | 说明 |
|------|------|
| `configure_from_template` | 通用模板配置，按模板名与参数执行 |
| `batch_configure` | 对多个已连接设备依次执行同一模板配置 |
| `configure_ac_network` | 一键配置 AC 基础网络（VLAN / VLANIF / DHCP / CAPWAP 源接口） |
| `configure_ac_wlan` | 一键配置 AC 无线业务（SSID / 安全 / VAP 绑定），可选同时添加 AP |
| `add_ap` | 向 AC 添加单个 AP，支持 MAC / SN 认证，可等待上线 |
| `auto_add_ap` | 自动扫描未认证 AP 并批量添加至 AC |

### 查看与维护

| 工具 | 说明 |
|------|------|
| `show_config` | 快捷查看配置。预设类型：current / this / ip / vlan / route / ospf / stp / vrrp / arp，也可传自定义 display 命令 |
| `show_ap_status` | 查看所有 AP 的在线状态（执行 display ap all） |
| `export_config` | 导出当前配置到 `exports/` 目录 |
| `reset_device` | **破坏性操作**：清除设备配置，可选重启 |

## 模板库（37 个）

模板位于 `templates/`，格式为 YAML frontmatter（参数定义）+ 条件块模板正文。
配置遵循 **自底向上、逐层推进** 的原则，按 5 个阶段顺序执行：

1. **打通底层** — VLAN / Trunk / 链路聚合 / 接口 IP
2. **防住二层环路** — STP / RSTP / MSTP
3. **三层路由** — 静态路由 / OSPF / BGP / VRRP / WAN 连接 / 策略路由 / VPN 隧道
4. **叠加服务** — DHCP / NAT / NTP / 管理 / 无线 / QoS / 端口镜像
5. **安全收尾** — ACL / AAA 认证 / 端口安全 / 防火墙策略 / IPSec

完整清单、阶段划分与配置流程图见 [`templates/_index.md`](templates/_index.md)。

调用示例：

```json
{
  "port": 2001,
  "template": "vlan",
  "params": { "config_type": "create", "vlan_ids": "10,20,30" }
}
```

每个模板的 `config_type` 取值与参数定义，可直接查阅对应 `.md` 文件的 frontmatter。

## 安全须知

- **`reset_device` 会清空设备配置且不可恢复。** 该工具必须显式传入 `confirm: true` 才会执行，
  并且会在执行前自动把当前配置备份到 `exports/backup_<port>_<时间戳>.txt`；备份失败则中止操作。
  `reboot` 参数默认为 `false`。
- **`export_config` 的写入路径被限制在 `exports/` 目录内**，无法通过 `../` 或绝对路径写到别处。
- **所有会产生设备副作用的工具调用都会记录审计日志**到 `logs/ops-YYYY-MM-DD.log`，
  包含调用参数、耗时与设备返回摘要，便于事后追溯"配置为什么没生效"。
- 同一设备上的操作按端口串行化，不会出现并发下发导致的命令交错。

## 故障排查

| 现象 | 排查方向 |
|------|----------|
| 模板未找到 | 确认 `templates/` 下对应 `.md` 存在，且文件必须以 `---` 开头的 frontmatter 起始。服务启动时会向 stderr 输出模板加载汇总（成功数量 + 失败清单） |
| 命令无法识别 | 确认设备型号与模板使用的 CLI 语法匹配。S5700 / S3700 / AC6005 / USG6000V 之间存在差异 |
| 连接失败 | 确认 eNSP 已把设备端口映射到本地 Telnet 端口；确认用户名密码配置正确。设备开启认证但未提供凭据时，会返回明确的认证失败提示 |
| 配置未生效 | 先查 `logs/` 下的审计日志确认命令是否真正下发；再用 `show_config` 回读设备当前配置 |
| 接口名对不上 | eNSP 拓扑中 `srcIndex` 从 0 开始编号，而 CLI 接口名从 1 开始。详见 [`docs/debug-standard.md`](docs/debug-standard.md) |

## 目录结构

```
ensp-mcp-server.js       MCP 服务主程序（16 个工具 + 模板引擎）
package.json             依赖与 ESM 声明
templates/               37 个配置模板 + _index.md 大纲
tests/                   回归测试（118 项断言，运行 npm test）
docs/debug-standard.md   排错标准检查清单（含真实踩坑案例）
docs/code-review-*.md    代码评估报告
docs/fix-report-*.md     修复报告
usg6000v_reference.md    USG6000V 防火墙命令参考（15 章）
exports/                 配置导出与备份目录（已 gitignore；内容可能含设备凭据，勿入库）
logs/                    操作审计日志（运行时自动创建，已 gitignore）
ensp_run_tmp.mjs         批处理驱动脚本：按 plan.json 顺序调用工具并输出 JSON
```

### 批处理驱动脚本

无需 AI 客户端即可批量执行工具调用，适合回归测试：

```bash
node ensp_run_tmp.mjs plan.json
```

`plan.json` 格式：

```json
{
  "operations": [
    { "name": "connect_device", "arguments": { "port": 2001 } },
    { "name": "show_config", "arguments": { "port": 2001, "type": "vlan" } }
  ]
}
```

## 许可证

见 [LICENSE](LICENSE)。
