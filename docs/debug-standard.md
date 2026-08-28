---
name: network-deploy-debug-standard
description: eNSP 多 VLAN 企业网络部署纠错标准检查清单 —— 端口映射、VLAN 生命周期、DHCP/VRRP/MSTP 逐层排查
metadata: 
  node_type: memory
  type: reference
  originSessionId: 6bd66429-e2f5-49ef-ab56-e63a522a2ae7
---

# eNSP 网络部署纠错标准

## 第 0 层：拓扑摸底（必须先做）

```yaml
必查项:
  - 设备端口号: eNSP 拓扑中每个设备的实际连接（拖线关系）
  - 设备型号: S5700 / S3700 / AC6005（决定 CLI 语法差异）
  - 接口命名规则:
    - S5700: GigabitEthernet0/0/X（1-based）
    - S3700: Ethernet0/0/X（1-based CLI，0-based 拓扑 srcIndex）
    - AC6005: GigabitEthernet0/0/X
  - 管理终端 com_port: 拓扑中终端设备（STA）可能无 com_port，只能用 GUI 配
```

### 端口映射陷阱（高频）

eNSP 拓扑中 `srcIndex` 从 0 开始编号，但 CLI 接口名从 1 开始：

| 拓扑 srcIndex | S3700 CLI | 备注 |
|---|---|---|
| 0 | Ethernet0/0/1 | 第一个口 |
| 1 | Ethernet0/0/2 | 第二个口 |
| 2 | Ethernet0/0/3 | **常见踩坑点** |

> **标准动作**：对每个设备执行 `display interface brief`，核对接口名与拓扑连线对应关系。

### 真实踩坑案例

**案例：LSW8 上 AP 实际接在 Eth0/0/3**

现象：向 LSW8 Eth0/0/2 下发 access vlan 100 配置后，AP 仍然获取旧 VLAN 的 IP。

排查过程：
1. `display interface brief` → 发现 Eth0/0/3 有流量，Eth0/0/2 无
2. 回溯拓扑文件，确认 AP 连线 srcIndex=2 → Ethernet0/0/3
3. 更正命令目标接口为 Eth0/0/3 后问题解决

教训：**不要靠记忆或拓扑截图确认接口号**，始终用 `display interface brief` 验证。

---

## 第 1 层：VLAN 生命周期检查

### 黄金法则：先创建，后引用

```mermaid
graph LR
    A[vlan batch N] --> B[port trunk allow-pass vlan N]
    A --> C[interface Vlanif N]
    A --> D[service-vlan vlan-id N]
```

- **必须先** `vlan batch N`，然后才能在 trunk / Vlanif / 业务模板中引用
- 漏掉 `vlan batch` 时 trunk allow-pass **不报错但广播不通**（静默丢包）

### 检查清单

```bash
display vlan              # 确认 VLAN 存在
display vlan N            # 查看 VLAN 包含哪些端口
display interface brief   # 确认端口模式正确
```

### 真实踩坑案例

**案例：LSW3/LSW4 漏配 `vlan batch 100`**

现象：AP 接入 VLAN 100 后无法获取 IP，display vlan 100 不显示，但 trunk 上已配置 `port trunk allow-pass vlan 100`。

根因：`port trunk allow-pass vlan 100` 不会自动创建 VLAN 100。VLAN 不存在时，该 VLAN 的广播帧在 trunk 上被静默丢弃，DHCP 请求到不了汇聚层。

教训：**添加新 VLAN 后，所有沿途交换机必须执行 `vlan batch N`**。检查顺序：`display vlan` → 确认存在 → 再查 trunk。

---

## 第 2 层：DHCP 排查（STA/AP 拿不到 IP）

### 标准排查流程

```
1. STA 无法获取 IP
   ├─ PC 在同一网段能否获取？ → 能：问题在上层路由/中继；不能：问题在本段 DHCP
   ├─ PC 能获取但 STA 不能？ → 检查无线模板 service-vlan 是否匹配
   │
   ├─ ping DHCP 服务器网关（VRRP VIP）通否？
   │   ├─ 通 → 检查 DHCP 池是否有空闲地址
   │   └─ 不通 → 检查 Vlanif 接口状态（display ip interface brief）
   │
   └─ display dhcp server ip-in-use pool vlanXX → 看分配记录
```

### 常见原因对照

| 现象 | 原因 | 排查命令 |
|---|---|---|
| DHCP 请求无响应 | 中继交换机 VLANIF 未创建或未配 relay | `display dhcp relay interface VlanifN` |
| DHCP 请求超时 | 中继到服务器的路由不通 | `display ip routing-table` |
| 特定 VLAN 不通 | trunk 未 allow-pass 或 vlan 未创建 | `display vlan N` |
| AP 获取 .252 而非 .253 | DHCP 从池尾分配（.253 可能被其他接口预留） | `display ip pool name vlanN used` |

### DHCP 分配顺序说明

VRP 的 `dhcp select interface` 模式下，地址从**池尾开始分配**（即从高地址到低地址）。因此：
- 第一台设备获取的 IP 是 **X.X.X.253**（排除接口 IP 后最高的可用地址）
- 第二台设备获取 **X.X.X.252**，依此类推
- 这是 VRP 的正常行为，不是地址耗尽或冲突

### 真实踩坑案例

**案例：Option 43 配置后 AP 仍然连接旧 AC**

现象：修改 Option 43 指向新 IP（192.168.100.200）后，AP 重启仍然注册到旧地址。

根因：AP 的 DHCP 租约未释放，仍在用旧 IP 和旧 Option 43 信息。需要释放 DHCP 租约后重新获取。

处理：`display ip pool name vlanN used` 查看旧 IP 是否还在用 → `dhcp server conflict` 查看冲突 → 释放 IP 后 AP 重新上线。

---

## 第 3 层：MSTP 环路检查

### 强制检查项

```bash
display stp brief          # 看端口角色（ROOT / DESI / ALTE / BACK）
display stp interface X    # 看单个端口状态
```

### 预期状态矩阵

| 设备 | 端口 | 预期角色 | 说明 |
|---|---|---|---|
| LSW3 (MSTI1 Root) | GE0/0/1 | ROOT | 上联汇聚 |
| LSW4 (MSTI1 Backup) | GE0/0/5 | ALTE/DISCARDING | 阻塞冗余链路 |
| LSW4 (MSTI2 Root) | GE0/0/1 | ROOT | 上联汇聚 |
| LSW3 (MSTI2 Backup) | GE0/0/5 | ALTE/DISCARDING | 阻塞冗余链路 |

> 如果 ALTE 端口处于 LEARNING/FORWARDING → 环路形成，立即排查

---

## 第 4 层：VRRP 主备检查

### 强制检查项

```bash
display vrrp brief
display vrrp               # 看优先级和状态
```

### 预期状态

| 设备 | 优先级 | 预期角色 | 说明 |
|---|---|---|---|
| LSW1 | 120 | Master | 主动抢占 |
| LSW2 | 100 | Backup | 备机，不抢占 |

> 如果双 Master → 检查 vrrp vrid 配置和 VLANIF 是否 up

---

## 第 5 层：AC + AP 无线排查

### 标准排查流程

```
1. AP 无法上线
   ├─ display ap all → AP 状态（normal / idle / fault）
   ├─ display ap unauthorized → 是否未认证
   ├─ AP 能否 Ping 通 AC 的 CAPWAP 源接口 IP？
   │   └─ 不通 → 检查管理 VLAN 全程可达性
   ├─ AC 上 display capwap source interface → 源接口配置
   └─ Option 43 是否正确？
       └─ AP 从 DHCP 获取的 IP 段 → display ip pool name vlanN used
           确认 AP 所在池有 Option 43

2. STA 能关联但拿不到 IP
   ├─ display vap-profile name xxx → VAP 绑定的 service-vlan
   ├─ 该 VLAN 的 DHCP 是否正常？（见第 2 层）
   └─ display station all → STA 是否关联成功

3. 无线认证失败
   ├─ display ap auth-mode → AC 上配置的认证模式
   └─ 如果为 mac-auth / sn-auth → display ap all 确认 AP 已通过认证
```

### Option 43 校验

```bash
# AP 管理 VLANIF 的 IP 转 Option 43 公式
# IP: 192.168.100.200 → hex: C0.A8.64.C8 → 0104C0A864C8
# 在 DHCP 池中确认：
display dhcp server option 43 pool vlan100
```

### 真实踩坑案例

**案例 1：AP 复位命令错误**

现象：在 AC 上执行 `reset ap ap-id 1`，报 "Unrecognized command"。
根因：AP 复位命令是 `ap-reset ap-id N`，且必须在 WLAN 视图下执行。
正确：`system-view` → `wlan` → `ap-reset ap-id 1`

**案例 2：CAPWAP 源接口变更未指定接口名**

现象：执行 `undo capwap source interface` 不带参数，报 "Incomplete command"。
根因：AC6005 的 `undo capwap source interface` 必须指定接口名。
正确：`undo capwap source interface Vlanif100`（然后应答 Y/N 确认）

**案例 3：VAP 模板配置文件模板少 service-vlan**

现象：执行 `service-vlan vlan-id 40` 时报 "Incomplete command"。
根因：VRP 中 service-vlan 的完整语法是 `service-vlan vlan-id N`，缺少 `vlan-id` 关键字导致失败。
正确：在 VAP 模板中必须使用 `service-vlan vlan-id N` 而非 `service-vlan N`。

---

## 第 6 层：设备 CLI 差异对照

| 操作 | S5700 | S3700 | AC6005 |
|---|---|---|---|
| 重置端口 | `clear configuration this`（接口视图） | `clear configuration interface EthX/X/X`（系统视图） | N/A |
| 改端口模式 | `undo port link-type` 直接改 | **不支持**，必须清掉重配 | N/A |
| DHCP DNS 配置 | `dns-list X.X.X.X` | `dns-list X.X.X.X` | `dhcp server dns-list X.X.X.X` |
| AP 复位 | N/A | N/A | WLAN 视图: `ap-reset ap-id N` |
| CAPWAP 源改回 | N/A | N/A | `undo capwap source interface VlanifN`（需指定接口名+答 Y） |
| 端口重置方式 | 接口视图下 `clear configuration this` | 系统视图下 `clear configuration interface EthX/X/X` | N/A |
| 无线业务 VLAN | N/A | N/A | VAP 模板: `service-vlan vlan-id N`（不可简写为 service-vlan N） |

---

## 第 7 层：常见配置错误速查表

### 命令语法错误 TOP 5

| 错误写法 | 正确写法 | 设备 | 错误现象 |
|---|---|---|---|
| `service-vlan N` | `service-vlan vlan-id N` | AC6005 | Incomplete command |
| `reset ap ap-id N` | `ap-reset ap-id N`（wlan 视图） | AC6005 | Unrecognized command |
| `dns-server X.X.X.X` | `dns-list X.X.X.X` | S5700 | Unrecognized command |
| `undo capwap source interface` | `undo capwap source interface VlanifN` | AC6005 | Incomplete command |
| `undo port link-type` | 先 `clear configuration interface EthX/X/X` | S3700 | Please renew the default configurations |
| GE0/0/0 | GE0/0/1（1-based） | S5700 | Wrong parameter |

### 逻辑错误 TOP 3

| 错误 | 表象 | 根因 |
|---|---|---|
| 漏配 `vlan batch N` | trunk 不通过该 VLAN 流量 | VLAN 不存在，广播静默丢弃 |
| AP 端口错配 | AP 配了配置但无效果 | 端口号 srcIndex 偏移（见第 0 层） |
| VAP 未绑定 radio | VAP 配置了但 STA 搜不到 SSID | VAP 模板绑定 AP 组时需要指定 `radio all` |

---

## 第 8 层：通用救急流程

当一条命令出错时，标准应对流程：

1. **读错误原文** — 不要只看译文，VRP 的错误信息很精确
2. **查视图** — 是否该先 `system-view` / `wlan` / `interface XX`？
3. **查拼写** — S5700 用 `dns-list` 而非 `dns-server`，`ap-reset` 而非 `reset ap`
4. **查顺序** — VLAN 是否已创建？接口是否已创建？
5. **查确认** — 是否忘了应答 `[Y/N]`？
6. **查状态** — `display this` 看当前视图已生效的配置

### 一键救急命令

```bash
display this                         # 看当前视图配置
display current-configuration | begin XX  # 看某段配置
display logbuffer                    # 看错误日志
display trapbuffer                   # 看 Trap 日志
```
