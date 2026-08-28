# eNSP 模板配置大纲

配置遵循 **自底向上、逐层推进** 的原则，按以下 5 个阶段顺序执行：
**打通底层 → 防环 → 路由 → 服务 → 安全**

---

## 阶段 1：打通底层 — VLAN / Trunk

> 目标：建立二层连通性，设备间能通。

| 模板 | 说明 |
|------|------|
| [vlan.md](vlan.md) | 创建 VLAN + 端口链路类型（Access/Trunk/Hybrid） |
| [eth_trunk.md](eth_trunk.md) | 链路聚合（手工/LACP） |
| [stack.md](stack.md) | 交换机堆叠（可选） |
| [ac_network.md](ac_network.md) | AC 基础网络（VLAN/Trunk/VLANIF/DHCP/CAPWAP 源接口） |
| [usg_interface.md](usg_interface.md) | USG 接口 IP / 服务管理 / 子接口 |
| [router_ip.md](router_ip.md) | 路由器 / 三层交换机接口 IP |
| [switch_port_ext.md](switch_port_ext.md) | 端口扩展：隔离 / 风暴控制 / 环路检测 / MAC 管理（可选） |

> **原则**：先不配任何安全策略，确保物理/链路层能通。

---

## 阶段 2：防住二层环路 — 生成树

> 目标：在引入路由之前防止广播风暴和环路。

| 模板 | 说明 |
|------|------|
| [stp.md](stp.md) | STP/RSTP/MSTP 模式 + 优先级 + 域配置 |

> **原则**：生成树收敛后再进入三层配置。

---

## 阶段 3：三层路由 — 网关和路由

> 目标：打通全网三层可达性，配置网关和路由协议。

| 模板 | 说明 |
|------|------|
| [static_route.md](static_route.md) | 静态路由（含默认路由） |
| [ospf.md](ospf.md) | OSPF 基本配置（Router-ID、区域、网段宣告） |
| [bgp.md](bgp.md) | BGP 基本配置（AS、对等体、宣告网段） |
| [vrrp.md](vrrp.md) | VRRP 虚拟路由冗余（网关 HA） |
| [ar_full.md](ar_full.md) (serial/pppoe/subinterface/backup) | AR WAN 连接（串口/PPPoE/子接口/备份链路） |
| [ar_pbr.md](ar_pbr.md) | 策略路由 PBR（多出口选路） |
| [ar_route_policy.md](ar_route_policy.md) | Route-Policy 路由策略（BGP/OSPF 路由控制） |
| [ar_vpn.md](ar_vpn.md) | VPN 隧道（GRE / IPSec Site-to-Site / L2TP LAC/LNS） |

> **原则**：先确保路由表完整可达，再叠加服务。

---

## 阶段 4：网络通了再加服务 — DHCP / NAT / 管理 / 无线

> 目标：在稳定的三层网络上叠加用户服务和管理能力。

| 模板 | 说明 |
|------|------|
| [dhcp_pool.md](dhcp_pool.md) | DHCP 全局地址池（网关、DNS、租期、Option） |
| [nat.md](nat.md) | NAT（Easy-IP / Server / 地址池） |
| [ntp.md](ntp.md) | NTP 时间同步（客户端/服务器/主时钟） |
| [ar_full.md](ar_full.md) (basic) | AR 系统基础（SSH/AAA/DNS/NTP/日志/时区） |
| [switch_mgmt.md](switch_mgmt.md) | 交换机管理（SSH/Console/Web/SNMP/LLDP） |
| [fw_basic.md](fw_basic.md) | USG 系统基础（时区/DNS/NTP/Web/日志） |
| [ac_wlan.md](ac_wlan.md) | AC 无线业务（SSID/安全/VAP/负载均衡/限速/WMM） |
| [ac_ap.md](ac_ap.md) | AC AP 管理（AP 添加/射频/信道/调优/频谱） |
| [ac_ap.md](ac_ap.md) | AC AP 管理（AP 添加/射频/信道/调优/频谱） |
| [ar_qos.md](ar_qos.md) | AR QoS（流分类/行为/策略/CAR/GTS/队列） |
| [switch_dhcp_relay.md](switch_dhcp_relay.md) | 接口 DHCP / DHCP 中继（VLANIF 分配地址） |
| [switch_mirror.md](switch_mirror.md) | 端口镜像（抓包排障） |
| [ar_services.md](ar_services.md) | AR 服务（NQA 链路检测 / SNMP / NAT ALG） |
| [ac_management.md](ac_management.md) | AC 管理（MAC 黑白名单 / Portal / AP 升级 / SNMP） |
| [usg_policy.md](usg_policy.md) | USG 带宽/流量策略（Bandwidth-Policy / Traffic-Policy） |

> **原则**：服务配置不影响已稳定的路由表；DHCP/NAT 依赖三层可达。

---

## 阶段 5：安全收尾 — ACL / 加固 / 防火墙策略

> 目标：在确认业务正常后收紧访问控制，做安全加固。

| 模板 | 说明 |
|------|------|
| [acl.md](acl.md) | ACL 规则 + 接口 traffic-filter |
| [aaa.md](aaa.md) | AAA / 802.1X / RADIUS 认证 |
| [switch_security.md](switch_security.md) | 端口安全 + DHCP Snooping + IPSG + DAI |
| [fw_security.md](fw_security.md) | 安全区域 + 域间策略 + NAT 策略 |
| [fw_profile.md](fw_profile.md) | AV 防病毒 / IPS / URL 过滤 / 文件/内容过滤 |
| [fw_ipsec.md](fw_ipsec.md) | IPSec VPN（IKE 策略 / 安全提议 / 隧道） |
| [usg_advanced.md](usg_advanced.md) | USG 安全增强（防攻击 / 黑名单 / 会话 / IP-Link / NAT ALG / NAT 回环） |
| [usg_enterprise.md](usg_enterprise.md) | USG 企业特性（用户认证 / LDAP / SNMP / L2TP / SSL VPN） |

> **原则**：先通后断 —— 业务确认正常后再收紧策略，避免安全策略阻挡调试。

---

## 配置流程图

```
┌────────────────────────────────────────────────────────┐
│ 阶段 1: 底层打通 ── VLAN / Trunk / 接口IP              │
└────────────────────┬───────────────────────────────────┘
                     │
┌────────────────────▼───────────────────────────────────┐
│ 阶段 2: 防环 ── STP / MSTP                              │
└────────────────────┬───────────────────────────────────┘
                     │
┌────────────────────▼───────────────────────────────────┐
│ 阶段 3: 路由 ── 静态路由 / OSPF / BGP / VRRP / WAN     │
└────────────────────┬───────────────────────────────────┘
                     │
┌────────────────────▼───────────────────────────────────┐
│ 阶段 4: 服务 ── DHCP / NAT / 管理 / 无线 / QoS         │
└────────────────────┬───────────────────────────────────┘
                     │
┌────────────────────▼───────────────────────────────────┐
│ 阶段 5: 安全收尾 ── ACL / 802.1X / 防火墙策略 / VPN    │
└────────────────────────────────────────────────────────┘
```

---

## 说明

- **可跳过阶段**：堆叠、BGP、VRRP、QoS、无线等按需跳过，其余阶段建议按序执行。
- **模板跨阶段**：部分模板（如 `ar_full.md`）含多个 config_type 分属不同阶段，选择对应类型即可。
- **故障排查**：如业务异常，先从阶段 1 开始逐层检查，优先确认下层是否完整。
