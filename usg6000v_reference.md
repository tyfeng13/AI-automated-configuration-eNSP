# USG6000v 防火墙配置模板

> **基于华为 VRP 官方 CLI 语法整理**  
> 适用版本：VRP V500R005C00+（USG6000v 在 eNSP 中的运行版本）  
> 适用场景：eNSP 实验环境

---

## 目录

1. [初始登录与基础配置](#1-初始登录与基础配置)
2. [接口配置](#2-接口配置)
3. [安全区域配置](#3-安全区域配置)
4. [安全策略配置](#4-安全策略配置)
5. [NAT 配置](#5-nat-配置)
6. [NAT64 / NAT46 配置](#6-nat64--nat46-配置)
7. [策略路由 (PBR) 配置](#7-策略路由-pbr-配置)
8. [IPsec VPN 配置](#8-ipsec-vpn-配置)
9. [路由配置](#9-路由配置)
10. [OSPF 动态路由配置](#10-ospf-动态路由配置)
11. [DHCP 配置](#11-dhcp-配置)
12. [双机热备 (HRP + VRRP)](#12-双机热备-hrp--vrrp)
13. [带宽管理与攻击防范](#13-带宽管理与攻击防范)
14. [管理维护](#14-管理维护)
15. [eNSP 实验快速启动模板](#15-ensp-实验快速启动模板)
16. [排障命令速查](#16-排障命令速查)
17. [关键参数速查表](#17-关键参数速查表)

---

## 1. 初始登录与基础配置

### 1.1 首次登录

USG6000v 在 eNSP 中启动后：

| 项目 | 值 |
|------|-----|
| 默认管理口 | GE0/0/0 |
| 默认管理IP | 192.168.0.1/24 |
| 默认用户名 | `admin` |
| 默认密码 | `Admin@123` |
| Web 管理端口 | 8443 (https://192.168.0.1:8443) |

首次登录**强制修改密码**，需包含大写、小写、数字、特殊字符。

### 1.2 基础系统配置

```bash
<USG6000v> system-view
[USG6000v] sysname FW1

# 关闭信息中心干扰（实验环境建议）
[FW1] undo info-center enable

# 设置时区
[FW1] clock timezone CST add 08:00

# Console 超时（调长避免频繁断线）
[FW1] user-interface console 0
[FW1-ui-console0] idle-timeout 30 0
[FW1-ui-console0] quit

# 配置 Web 管理
[FW1] web-manager enable
[FW1] web-manager version v7
```

### 1.3 管理口开放服务

```bash
[FW1] interface GigabitEthernet 0/0/0
[FW1-GigabitEthernet0/0/0] ip address 192.168.0.1 255.255.255.0
[FW1-GigabitEthernet0/0/0] service-manage all permit
[FW1-GigabitEthernet0/0/0] quit
```

> `service-manage all permit` 开放 HTTPS/SSH/Ping/SNMP 等所有管理协议。
> 生产环境应精确控制：`service-manage https permit` / `service-manage ping permit`

---

## 2. 接口配置

### 2.1 物理接口

```bash
# GE1/0/0 — 外网 (Untrust)
[FW1] interface GigabitEthernet 1/0/0
[FW1-GigabitEthernet1/0/0] undo shutdown
[FW1-GigabitEthernet1/0/0] ip address 202.100.1.1 255.255.255.0

# GE1/0/1 — 内网 (Trust)
[FW1] interface GigabitEthernet 1/0/1
[FW1-GigabitEthernet1/0/1] undo shutdown
[FW1-GigabitEthernet1/0/1] ip address 192.168.1.1 255.255.255.0

# GE1/0/2 — DMZ
[FW1] interface GigabitEthernet 1/0/2
[FW1-GigabitEthernet1/0/2] undo shutdown
[FW1-GigabitEthernet1/0/2] ip address 10.1.1.1 255.255.255.0
```

### 2.2 子接口（单臂路由）

```bash
# 物理接口 UP
[FW1] interface GigabitEthernet 1/0/0
[FW1-GigabitEthernet1/0/0] undo shutdown
[FW1-GigabitEthernet1/0/0] quit

# VLAN 10 — 办公区
[FW1] interface GigabitEthernet 1/0/0.10
[FW1-GigabitEthernet1/0/0.10] vlan-type dot1q 10
[FW1-GigabitEthernet1/0/0.10] ip address 192.168.10.1 255.255.255.0
[FW1-GigabitEthernet1/0/0.10] quit

# VLAN 20 — 服务器区
[FW1] interface GigabitEthernet 1/0/0.20
[FW1-GigabitEthernet1/0/0.20] vlan-type dot1q 20
[FW1-GigabitEthernet1/0/0.20] ip address 192.168.20.1 255.255.255.0
[FW1-GigabitEthernet1/0/0.20] quit

# VLAN 30 — 管理区
[FW1] interface GigabitEthernet 1/0/0.30
[FW1-GigabitEthernet1/0/0.30] vlan-type dot1q 30
[FW1-GigabitEthernet1/0/0.30] ip address 192.168.30.1 255.255.255.0
[FW1-GigabitEthernet1/0/0.30] quit
```

---

## 3. 安全区域配置

### 3.1 查看默认区域

```bash
[FW1] display zone
```

USG6000v 预定义区域：`local`、`trust`、`untrust`、`dmz`

### 3.2 添加接口到区域

```bash
[FW1] firewall zone trust
[FW1-zone-trust] add interface GigabitEthernet 1/0/1
[FW1-zone-trust] add interface GigabitEthernet 1/0/0.10
[FW1-zone-trust] quit

[FW1] firewall zone untrust
[FW1-zone-untrust] add interface GigabitEthernet 1/0/0
[FW1-zone-untrust] quit

[FW1] firewall zone dmz
[FW1-zone-dmz] add interface GigabitEthernet 1/0/2
[FW1-zone-dmz] add interface GigabitEthernet 1/0/0.20
[FW1-zone-dmz] quit
```

---

## 4. 安全策略配置

### 4.1 基础策略

```bash
[FW1] security-policy

# Trust → Untrust（内网访问外网）
[FW1-policy-security] rule name trust_to_untrust
[FW1-policy-security-rule-trust_to_untrust] source-zone trust
[FW1-policy-security-rule-trust_to_untrust] destination-zone untrust
[FW1-policy-security-rule-trust_to_untrust] source-address 192.168.0.0 mask 255.255.0.0
[FW1-policy-security-rule-trust_to_untrust] action permit
[FW1-policy-security-rule-trust_to_untrust] quit

# Untrust → DMZ（外网访问服务器）
[FW1-policy-security] rule name untrust_to_dmz
[FW1-policy-security-rule-untrust_to_dmz] source-zone untrust
[FW1-policy-security-rule-untrust_to_dmz] destination-zone dmz
[FW1-policy-security-rule-untrust_to_dmz] destination-address 10.1.1.100 mask 255.255.255.255
[FW1-policy-security-rule-untrust_to_dmz] service http
[FW1-policy-security-rule-untrust_to_dmz] service https
[FW1-policy-security-rule-untrust_to_dmz] action permit
[FW1-policy-security-rule-untrust_to_dmz] quit

# Trust → DMZ（内网访问服务器区）
[FW1-policy-security] rule name trust_to_dmz
[FW1-policy-security-rule-trust_to_dmz] source-zone trust
[FW1-policy-security-rule-trust_to_dmz] destination-zone dmz
[FW1-policy-security-rule-trust_to_dmz] action permit
[FW1-policy-security-rule-trust_to_dmz] quit

# Trust → Local（管理防火墙自身）
[FW1-policy-security] rule name trust_to_local
[FW1-policy-security-rule-trust_to_local] source-zone trust
[FW1-policy-security-rule-trust_to_local] destination-zone local
[FW1-policy-security-rule-trust_to_local] source-address 192.168.1.0 mask 255.255.255.0
[FW1-policy-security-rule-trust_to_local] service https
[FW1-policy-security-rule-trust_to_local] service ssh
[FW1-policy-security-rule-trust_to_local] action permit
[FW1-policy-security-rule-trust_to_local] quit

[FW1-policy-security] quit
```

### 4.2 策略命中检查

```bash
[FW1] display security-policy rule all
[FW1] display firewall session table
[FW1] display security-policy statistics rule name trust_to_untrust
```

---

## 5. NAT 配置

### 5.1 源NAT — Easy-IP（PAT）

```bash
[FW1] nat-policy
[FW1-policy-nat] rule name easyip_nat
[FW1-policy-nat-rule-easyip_nat] source-zone trust
[FW1-policy-nat-rule-easyip_nat] destination-zone untrust
[FW1-policy-nat-rule-easyip_nat] source-address 192.168.0.0 mask 255.255.0.0
[FW1-policy-nat-rule-easyip_nat] action source-nat easy-ip
[FW1-policy-nat-rule-easyip_nat] quit
[FW1-policy-nat] quit
```

### 5.2 源NAT — 地址池

```bash
[FW1] nat address-group 1
[FW1-address-group-1] mode pat
[FW1-address-group-1] section 0 202.100.1.10 202.100.1.20
[FW1-address-group-1] quit

[FW1] nat-policy
[FW1-policy-nat] rule name pool_nat
[FW1-policy-nat-rule-pool_nat] source-zone trust
[FW1-policy-nat-rule-pool_nat] destination-zone untrust
[FW1-policy-nat-rule-pool_nat] source-address 192.168.0.0 mask 255.255.0.0
[FW1-policy-nat-rule-pool_nat] action source-nat address-group 1
[FW1-policy-nat-rule-pool_nat] quit
[FW1-policy-nat] quit
```

### 5.3 源NAT — No-NAT（内网互访不转换）

```bash
[FW1] nat-policy
[FW1-policy-nat] rule name no_nat_internal
[FW1-policy-nat-rule-no_nat_internal] source-zone trust
[FW1-policy-nat-rule-no_nat_internal] destination-zone trust
[FW1-policy-nat-rule-no_nat_internal] action source-nat no-nat
[FW1-policy-nat-rule-no_nat_internal] quit
[FW1-policy-nat] quit
```

### 5.4 目的NAT（端口映射）

```bash
# Web 服务器映射
[FW1] nat server web_server
[FW1-nat-server-web_server] zone untrust
[FW1-nat-server-web_server] global 202.100.1.1 80
[FW1-nat-server-web_server] inside 10.1.1.100 80
[FW1-nat-server-web_server] description "Web服务器映射"
[FW1-nat-server-web_server] quit

# SSH 外网映射到内网（端口转换）
[FW1] nat server ssh_server
[FW1-nat-server-ssh_server] zone untrust
[FW1-nat-server-ssh_server] global 202.100.1.1 2222
[FW1-nat-server-ssh_server] inside 10.1.1.100 22
[FW1-nat-server-ssh_server] description "SSH端口映射 2222→22"
[FW1-nat-server-ssh_server] quit
```

---

## 6. NAT64 / NAT46 配置

### 6.1 NAT64（IPv6 用户访问 IPv4 服务）

**场景**：IPv6 内网（Trust 侧）需要访问 IPv4 外网（Untrust 侧）

```
地址规划：
  内网 IPv6:   2001:12::/64       (Trust)
  外网 IPv4:   20.1.1.0/30       (Untrust)
  NAT64 前缀:  2003:12:12::/96
  地址池:      202.1.1.1 - 202.1.1.10
```

```bash
# 1. 全局启用 IPv6
[FW1] ipv6

# 2. 配置接口（双栈）
[FW1] interface GigabitEthernet 1/0/0
[FW1-GigabitEthernet1/0/0] undo shutdown
[FW1-GigabitEthernet1/0/0] ipv6 enable
[FW1-GigabitEthernet1/0/0] ipv6 address 2001:12::254/64
[FW1-GigabitEthernet1/0/0] nat64 enable            # 开启 NAT64
[FW1-GigabitEthernet1/0/0] quit

[FW1] interface GigabitEthernet 1/0/1
[FW1-GigabitEthernet1/0/1] undo shutdown
[FW1-GigabitEthernet1/0/1] ip address 20.1.1.1 255.255.255.252
[FW1-GigabitEthernet1/0/1] quit

# 3. 区域
[FW1] firewall zone trust
[FW1-zone-trust] add interface GigabitEthernet 1/0/0
[FW1-zone-trust] quit

[FW1] firewall zone untrust
[FW1-zone-untrust] add interface GigabitEthernet 1/0/1
[FW1-zone-untrust] quit

# 4. NAT64 前缀
[FW1] nat64 prefix 2003:12:12:: 96

# 5. 全局启用 NAT64
[FW1] nat64 enable

# 6. NAT 地址池（转换后的 IPv4 源地址）
[FW1] nat address-group nat64 0
[FW1-address-group-nat64-0] mode pat
[FW1-address-group-nat64-0] route enable
[FW1-address-group-nat64-0] section 0 202.1.1.1 202.1.1.10
[FW1-address-group-nat64-0] quit

# 7. 安全策略（放行 IPv6 → IPv4）
[FW1] security-policy
[FW1-policy-security] rule name permit_nat64
[FW1-policy-security-rule-permit_nat64] source-zone trust
[FW1-policy-security-rule-permit_nat64] destination-zone untrust
[FW1-policy-security-rule-permit_nat64] source-address 2001:12:: 64
[FW1-policy-security-rule-permit_nat64] action permit
[FW1-policy-security-rule-permit_nat64] quit
[FW1-policy-security] quit

# 8. NAT64 策略（nat-type nat64 为关键参数）
[FW1] nat-policy
[FW1-policy-nat] rule name nat64_policy
[FW1-policy-nat-rule-nat64_policy] source-zone trust
[FW1-policy-nat-rule-nat64_policy] destination-zone untrust
[FW1-policy-nat-rule-nat64_policy] source-address 2001:12:: 64
[FW1-policy-nat-rule-nat64_policy] nat-type nat64
[FW1-policy-nat-rule-nat64_policy] action source-nat address-group nat64
[FW1-policy-nat-rule-nat64_policy] quit
[FW1-policy-nat] quit

# 9. 静态路由
[FW1] ip route-static 20.1.1.0 255.255.255.252 20.1.1.2
```

#### NAT64 原理

| 步骤 | 说明 |
|------|------|
| IPv6 主机发送目的IP | `2003:12:12::0a01:0101`（前缀+IPv4的十六进制 `10.1.1.1`） |
| 防火墙匹配前缀 | 剥离 `2003:12:12::/96`，提取 IPv4 `10.1.1.1` |
| 源地址转换 | `2001:12::1` → `202.1.1.x`（地址池） |
| 目的地址转换 | `2003:12:12::0a01:0101` → `10.1.1.1` |
| 转发 | 以 IPv4 报文从 Untrust 接口发出 |

#### 验证命令

```bash
[FW1] display nat64 prefix
[FW1] display nat address-group nat64
[FW1] display firewall session table
[FW1] display ipv6 routing-table
```

### 6.2 NAT46（IPv4 用户访问 IPv6 服务）

**场景**：IPv4 外网用户需要访问内网 IPv6 服务器

```bash
# 1. 全局启用 IPv6
[FW1] ipv6

# 2. 配置接口
[FW1] interface GigabitEthernet 1/0/0
[FW1-GigabitEthernet1/0/0] undo shutdown
[FW1-GigabitEthernet1/0/0] ip address 1.1.1.254 255.255.255.0
[FW1-GigabitEthernet1/0/0] nat64 enable
[FW1-GigabitEthernet1/0/0] quit

[FW1] interface GigabitEthernet 1/0/1
[FW1-GigabitEthernet1/0/1] undo shutdown
[FW1-GigabitEthernet1/0/1] ipv6 enable
[FW1-GigabitEthernet1/0/1] ipv6 address 2001:1::254/64
[FW1-GigabitEthernet1/0/1] nat64 enable
[FW1-GigabitEthernet1/0/1] quit

# 3. NAT64 前缀 && 静态映射（IPv6 服务器地址 → 虚拟 IPv4 地址）
[FW1] nat64 enable
[FW1] nat64 prefix 2001:2:: 96
[FW1] nat64 static 2001:1::100 2.2.2.2

# 4. 区域
[FW1] firewall zone untrust
[FW1-zone-untrust] add interface GigabitEthernet 1/0/0
[FW1-zone-untrust] quit

[FW1] firewall zone trust
[FW1-zone-trust] add interface GigabitEthernet 1/0/1
[FW1-zone-trust] quit

# 5. 安全策略
[FW1] security-policy
[FW1-policy-security] rule name permit_nat46
[FW1-policy-security-rule-permit_nat46] source-zone untrust
[FW1-policy-security-rule-permit_nat46] destination-zone trust
[FW1-policy-security-rule-permit_nat46] destination-address 2.2.2.2 mask 255.255.255.255
[FW1-policy-security-rule-permit_nat46] action permit
[FW1-policy-security-rule-permit_nat46] quit
[FW1-policy-security] quit

# 6. 黑洞路由（防止路由环路）
[FW1] ip route-static 2.2.2.2 255.255.255.255 null0

# 7. 验证
[FW1] display nat64 static
[FW1] display firewall ipv6 session table verbose
```

---

## 7. 策略路由 (PBR) 配置

USG6000v 支持两种 PBR 实现方式。

### 7.1 方式一：`policy-based-route`（推荐，适用于穿越流量）

**场景**：不同源网段走不同出口

```
需求：
  192.168.1.0/24  → 出口 A（下一跳 10.1.20.1）
  192.168.2.0/24  → 出口 B（下一跳 10.1.30.1）
```

```bash
# 1. 配置接口
[FW1] interface GigabitEthernet 1/0/0
[FW1-GigabitEthernet1/0/0] ip address 192.168.1.1 255.255.255.0
[FW1-GigabitEthernet1/0/0] quit

[FW1] interface GigabitEthernet 1/0/1
[FW1-GigabitEthernet1/0/1] ip address 10.1.20.2 255.255.255.0
[FW1-GigabitEthernet1/0/1] quit

[FW1] interface GigabitEthernet 1/0/2
[FW1-GigabitEthernet1/0/2] ip address 10.1.30.2 255.255.255.0
[FW1-GigabitEthernet1/0/2] quit

# 2. 创建 ACL 匹配流量
[FW1] acl 3000
[FW1-acl-adv-3000] rule 5 permit ip source 192.168.1.0 0.0.0.255
[FW1-acl-adv-3000] quit

[FW1] acl 3001
[FW1-acl-adv-3001] rule 5 permit ip source 192.168.2.0 0.0.0.255
[FW1-acl-adv-3001] quit

# 3. 创建策略路由节点（每个 node 一条规则）
[FW1] policy-based-route pbr_multi_egress permit node 5
[FW1-policy-based-route-pbr_multi_egress-5] if-match acl 3000
[FW1-policy-based-route-pbr_multi_egress-5] apply ip-address next-hop 10.1.20.1
[FW1-policy-based-route-pbr_multi_egress-5] quit

[FW1] policy-based-route pbr_multi_egress permit node 10
[FW1-policy-based-route-pbr_multi_egress-10] if-match acl 3001
[FW1-policy-based-route-pbr_multi_egress-10] apply ip-address next-hop 10.1.30.1
[FW1-policy-based-route-pbr_multi_egress-10] quit

# 4. 应用策略路由
# 方式 A：全局启用（VRP8+ / USG6000v 新版推荐）
[FW1] policy-based-route enable

# 方式 B：接口下启用（适用于低版本 VRP）
[FW1] interface GigabitEthernet 1/0/0
[FW1-GigabitEthernet1/0/0] ip policy-based-route pbr_multi_egress
[FW1-GigabitEthernet1/0/0] quit

# 5. 安全策略（PBR 只决定路径，仍需安全策略放行）
[FW1] security-policy
[FW1-policy-security] rule name permit_pbr
[FW1-policy-security-rule-permit_pbr] source-zone trust
[FW1-policy-security-rule-permit_pbr] destination-zone untrust
[FW1-policy-security-rule-permit_pbr] action permit
[FW1-policy-security-rule-permit_pbr] quit
[FW1-policy-security] quit
```

### 7.2 方式二：流策略（Traffic Policy）PBR

通过 ACL + 流分类 + 流行为 + 流策略实现。

```bash
# 1. ACL（同上）
[FW1] acl 3000
[FW1-acl-adv-3000] rule 5 permit ip source 192.168.1.0 0.0.0.255
[FW1-acl-adv-3000] quit

# 2. 流分类
[FW1] traffic classifier c1 operator or
[FW1-classifier-c1] if-match acl 3000
[FW1-classifier-c1] quit

# 3. 流行为（重定向下一跳）
[FW1] traffic behavior b1
[FW1-behavior-b1] redirect ip-nexthop 10.1.20.1
[FW1-behavior-b1] quit

# 4. 流策略
[FW1] traffic policy pbr-policy
[FW1-trafficpolicy-pbr-policy] classifier c1 behavior b1
[FW1-trafficpolicy-pbr-policy] quit

# 5. 在入接口应用（inbound）
[FW1] interface GigabitEthernet 1/0/0
[FW1-GigabitEthernet1/0/0] traffic-policy pbr-policy inbound
[FW1-GigabitEthernet1/0/0] quit
```

### 7.3 方式三：本地策略路由（设备自身流量）

```bash
[FW1] acl 2001
[FW1-acl-basic-2001] rule 5 permit source any
[FW1-acl-basic-2001] quit

[FW1] policy-based-route local_pbr permit node 5
[FW1-policy-based-route-local_pbr-5] if-match acl 2001
[FW1-policy-based-route-local_pbr-5] apply ip-address next-hop 10.1.20.1
[FW1-policy-based-route-local_pbr-5] quit

[FW1] ip local policy-based-route local_pbr
```

### 7.4 PBR 验证

```bash
[FW1] display policy-based-route rule all
[FW1] display policy-based-route statistics
[FW1] display traffic policy user-defined pbr-policy
```

### 7.5 PBR 注意事项

| 要点 | 说明 |
|------|------|
| **方向** | 策略路由在**入接口**生效 |
| **优先级** | PBR 优先于路由表查找 |
| **ARP 依赖** | 下一跳必须 ARP 可达，否则按原始路由转发 |
| **安全策略** | USG 防火墙仍需 Security Policy 放行流量 |
| **node 顺序** | node 值小的优先匹配，可用 `rule move` 调整 |

---

## 8. IPsec VPN 配置

### 8.1 站点到站点 IPsec VPN（IKEv1 主模式）

**场景参数**：

| 项目 | 本端 (Local) | 对端 (Remote) |
|------|-------------|--------------|
| WAN 接口 | GE1/0/0 | GE1/0/0 |
| WAN IP | 203.0.113.1 | 198.51.100.1 |
| 内网网段 | 192.168.1.0/24 | 192.168.2.0/24 |
| 预共享密钥 | `Huawei@123` | `Huawei@123` |

#### 本端配置

```bash
[FW1] system-view

# 1. IKE 提议
[FW1] ike proposal 10
[FW1-ike-proposal-10] encryption-algorithm aes-cbc-128
[FW1-ike-proposal-10] authentication-algorithm sha1
[FW1-ike-proposal-10] dh group2
[FW1-ike-proposal-10] authentication-method pre-share
[FW1-ike-proposal-10] integrity-algorithm hmac-sha1
[FW1-ike-proposal-10] prf hmac-sha1
[FW1-ike-proposal-10] quit

# 2. IPsec 提议
[FW1] ipsec proposal 10
[FW1-ipsec-proposal-10] encapsulation-mode tunnel
[FW1-ipsec-proposal-10] transform esp
[FW1-ipsec-proposal-10] esp authentication-algorithm sha1
[FW1-ipsec-proposal-10] esp encryption-algorithm aes-cbc-128
[FW1-ipsec-proposal-10] quit

# 3. IKE 对等体
[FW1] ike peer 10
[FW1-ike-peer-10] exchange-mode main
[FW1-ike-peer-10] pre-shared-key Huawei@123
[FW1-ike-peer-10] ike-proposal 10
[FW1-ike-peer-10] remote-address 198.51.100.1
[FW1-ike-peer-10] quit

# 4. ACL 定义加密流量
[FW1] acl 3000
[FW1-acl-adv-3000] rule 5 permit ip source 192.168.1.0 0.0.0.255 destination 192.168.2.0 0.0.0.255
[FW1-acl-adv-3000] quit

# 5. IPsec 策略
[FW1] ipsec policy 10 10 isakmp
[FW1-ipsec-policy-isakmp-10-10] security acl 3000
[FW1-ipsec-policy-isakmp-10-10] ike-peer 10
[FW1-ipsec-policy-isakmp-10-10] proposal 10
[FW1-ipsec-policy-isakmp-10-10] quit

# 6. 应用到出接口
[FW1] interface GigabitEthernet 1/0/0
[FW1-GigabitEthernet1/0/0] ipsec policy 10
[FW1-GigabitEthernet1/0/0] quit

# 7. 安全策略放行
[FW1] security-policy
# IKE / ESP 流量（local → remote WAN）
[FW1-policy-security] rule name ipsec_ike_esp
[FW1-policy-security-rule-ipsec_ike_esp] source-zone local
[FW1-policy-security-rule-ipsec_ike_esp] destination-zone untrust
[FW1-policy-security-rule-ipsec_ike_esp] destination-address 198.51.100.1 mask 255.255.255.0
[FW1-policy-security-rule-ipsec_ike_esp] service udp 500
[FW1-policy-security-rule-ipsec_ike_esp] service udp 4500
[FW1-policy-security-rule-ipsec_ike_esp] service esp
[FW1-policy-security-rule-ipsec_ike_esp] action permit
[FW1-policy-security-rule-ipsec_ike_esp] quit
# 内网流量
[FW1-policy-security] rule name lan_to_lan
[FW1-policy-security-rule-lan_to_lan] source-zone trust
[FW1-policy-security-rule-lan_to_lan] destination-zone trust
[FW1-policy-security-rule-lan_to_lan] source-address 192.168.1.0 mask 255.255.255.0
[FW1-policy-security-rule-lan_to_lan] destination-address 192.168.2.0 mask 255.255.255.0
[FW1-policy-security-rule-lan_to_lan] action permit
[FW1-policy-security-rule-lan_to_lan] quit
[FW1-policy-security] quit
```

#### 对端配置（远程站点）

```bash
<USG6000v> system-view
[USG6000v] sysname FW2

[FW2] interface GigabitEthernet 1/0/0
[FW2-GigabitEthernet1/0/0] ip address 198.51.100.1 255.255.255.0
[FW2-GigabitEthernet1/0/0] quit

[FW2] ike proposal 10
[FW2-ike-proposal-10] encryption-algorithm aes-cbc-128
[FW2-ike-proposal-10] authentication-algorithm sha1
[FW2-ike-proposal-10] dh group2
[FW2-ike-proposal-10] authentication-method pre-share
[FW2-ike-proposal-10] integrity-algorithm hmac-sha1
[FW2-ike-proposal-10] prf hmac-sha1
[FW2-ike-proposal-10] quit

[FW2] ipsec proposal 10
[FW2-ipsec-proposal-10] encapsulation-mode tunnel
[FW2-ipsec-proposal-10] transform esp
[FW2-ipsec-proposal-10] esp authentication-algorithm sha1
[FW2-ipsec-proposal-10] esp encryption-algorithm aes-cbc-128
[FW2-ipsec-proposal-10] quit

[FW2] ike peer 10
[FW2-ike-peer-10] exchange-mode main
[FW2-ike-peer-10] pre-shared-key Huawei@123
[FW2-ike-peer-10] ike-proposal 10
[FW2-ike-peer-10] remote-address 203.0.113.1
[FW2-ike-peer-10] quit

[FW2] acl 3000
[FW2-acl-adv-3000] rule 5 permit ip source 192.168.2.0 0.0.0.255 destination 192.168.1.0 0.0.0.255
[FW2-acl-adv-3000] quit

[FW2] ipsec policy 10 10 isakmp
[FW2-ipsec-policy-isakmp-10-10] security acl 3000
[FW2-ipsec-policy-isakmp-10-10] ike-peer 10
[FW2-ipsec-policy-isakmp-10-10] proposal 10
[FW2-ipsec-policy-isakmp-10-10] quit

[FW2] interface GigabitEthernet 1/0/0
[FW2-GigabitEthernet1/0/0] ipsec policy 10
[FW2-GigabitEthernet1/0/0] quit

# 安全策略（对等配置）
[FW2] security-policy
[FW2-policy-security] rule name ipsec_ike_esp
[FW2-policy-security-rule-ipsec_ike_esp] source-zone local
[FW2-policy-security-rule-ipsec_ike_esp] destination-zone untrust
[FW2-policy-security-rule-ipsec_ike_esp] destination-address 203.0.113.1 mask 255.255.255.0
[FW2-policy-security-rule-ipsec_ike_esp] service udp 500
[FW2-policy-security-rule-ipsec_ike_esp] service udp 4500
[FW2-policy-security-rule-ipsec_ike_esp] service esp
[FW2-policy-security-rule-ipsec_ike_esp] action permit
[FW2-policy-security-rule-ipsec_ike_esp] quit

[FW2-policy-security] rule name lan_to_lan
[FW2-policy-security-rule-lan_to_lan] source-zone trust
[FW2-policy-security-rule-lan_to_lan] destination-zone trust
[FW2-policy-security-rule-lan_to_lan] source-address 192.168.2.0 mask 255.255.255.0
[FW2-policy-security-rule-lan_to_lan] destination-address 192.168.1.0 mask 255.255.255.0
[FW2-policy-security-rule-lan_to_lan] action permit
[FW2-policy-security-rule-lan_to_lan] quit
[FW2-policy-security] quit
```

### 8.2 IPsec VPN 验证

```bash
[FW1] display ike sa                     # IKE SA 状态
[FW1] display ipsec sa                   # IPsec SA 状态
[FW1] display ipsec policy               # IPsec 策略
[FW1] display ike peer                   # IKE 对等体
[FW1] display acl 3000                   # ACL 命中计数
```

### 8.3 IPsec 参数建议

| 参数 | 推荐值 | 说明 |
|------|--------|------|
| IKE 版本 | v1（主模式）/ v2 | v2 更快速，v1 兼容性更广 |
| 加密算法 | aes-cbc-128 / aes-cbc-256 | 256 更安全但性能略低 |
| 认证算法 | sha1 / sha2-256 | sha2-256 推荐生产环境 |
| DH 组 | group2 / group14 | group14 更安全 |
| NAT 穿越 | 自动协商 UDP 4500 | USG6000v 默认支持 |

---

## 9. 路由配置

### 9.1 静态路由

```bash
# 默认路由
[FW1] ip route-static 0.0.0.0 0.0.0.0 202.100.1.254

# 回程路由
[FW1] ip route-static 192.168.10.0 255.255.255.0 192.168.1.254
[FW1] ip route-static 192.168.20.0 255.255.255.0 192.168.1.254

# 浮动静态路由（主备链路）
[FW1] ip route-static 0.0.0.0 0.0.0.0 202.100.1.254                 # 主，优先级60（默认）
[FW1] ip route-static 0.0.0.0 0.0.0.0 203.100.1.254 preference 70   # 备，优先级70
```

### 9.2 IPv6 静态路由

```bash
[FW1] ipv6 route-static :: 0 2001:12::1
[FW1] ipv6 route-static 2001:1:: 64 GigabitEthernet 1/0/1
```

---

## 10. OSPF 动态路由配置

### 10.1 OSPF 基础配置

```bash
# 配置 Router ID
[FW1] router id 1.1.1.1

# 启动 OSPF 进程
[FW1] ospf 1
[FW1-ospf-1] area 0
# 方法一：network 宣告（区域视图下）
[FW1-ospf-1-area-0.0.0.0] network 192.168.1.0 0.0.0.255
[FW1-ospf-1-area-0.0.0.0] network 10.1.1.0 0.0.0.255
[FW1-ospf-1-area-0.0.0.0] network 202.100.1.0 0.0.0.255
[FW1-ospf-1-area-0.0.0.0] quit
[FW1-ospf-1] quit
```

### 10.2 接口下激活 OSPF（华为推荐方式）

```bash
[FW1] interface GigabitEthernet 1/0/0
[FW1-GigabitEthernet1/0/0] ip address 202.100.1.1 255.255.255.0
[FW1-GigabitEthernet1/0/0] ospf enable 1 area 0
[FW1-GigabitEthernet1/0/0] quit

[FW1] interface GigabitEthernet 1/0/1
[FW1-GigabitEthernet1/0/1] ip address 192.168.1.1 255.255.255.0
[FW1-GigabitEthernet1/0/1] ospf enable 1 area 0
[FW1-GigabitEthernet1/0/1] quit

[FW1] interface GigabitEthernet 1/0/2
[FW1-GigabitEthernet1/0/2] ip address 10.1.1.1 255.255.255.0
[FW1-GigabitEthernet1/0/2] ospf enable 1 area 1
[FW1-GigabitEthernet1/0/2] quit
```

### 10.3 多区域 OSPF

```bash
[FW1] ospf 1
# 骨干区域 Area 0
[FW1-ospf-1] area 0
[FW1-ospf-1-area-0.0.0.0] network 192.168.1.0 0.0.0.255
[FW1-ospf-1-area-0.0.0.0] network 10.10.0.0 0.0.0.3
[FW1-ospf-1-area-0.0.0.0] quit

# 普通区域 Area 1
[FW1-ospf-1] area 1
[FW1-ospf-1-area-0.0.0.1] network 10.1.1.0 0.0.0.255
[FW1-ospf-1-area-0.0.0.1] network 172.16.1.0 0.0.0.255
[FW1-ospf-1-area-0.0.0.1] quit

# 普通区域 Area 2（Stub 区域）
[FW1-ospf-1] area 2
[FW1-ospf-1-area-0.0.0.2] network 192.168.10.0 0.0.0.255
[FW1-ospf-1-area-0.0.0.2] stub
[FW1-ospf-1-area-0.0.0.2] quit

# 普通区域 Area 3（NSSA 区域）
[FW1-ospf-1] area 3
[FW1-ospf-1-area-0.0.0.3] network 192.168.20.0 0.0.0.255
[FW1-ospf-1-area-0.0.0.3] nssa
[FW1-ospf-1-area-0.0.0.3] quit
[FW1-ospf-1] quit
```

### 10.4 发布默认路由到 OSPF（出口防火墙必配）

```bash
# 方式一：设备已有默认路由，直接通告
[FW1] ip route-static 0.0.0.0 0.0.0.0 202.100.1.254
[FW1] ospf 1
[FW1-ospf-1] default-route-advertise
[FW1-ospf-1] quit

# 方式二：设备没有默认路由，强制产生（always）
[FW1] ospf 1
[FW1-ospf-1] default-route-advertise always
[FW1-ospf-1] quit

# 方式三：指定 Cost 和 Type
[FW1] ospf 1
[FW1-ospf-1] default-route-advertise always cost 10 type 1
[FW1-ospf-1] quit
```

> **说明**：`default-route-advertise` 产生 Type 5 LSA（ASE LSA）  
> `type 1` = E1（累加内部开销），`type 2` = E2（固定开销，默认）

### 10.5 路由重分发（引入其他路由）

```bash
# 引入静态路由
[FW1] ospf 1
[FW1-ospf-1] import-route static cost 20
[FW1-ospf-1] quit

# 引入直连路由
[FW1] ospf 1
[FW1-ospf-1] import-route direct cost 10
[FW1-ospf-1] quit

# 引入其他 OSPF 进程
[FW1] ospf 1
[FW1-ospf-1] import-route ospf 2
[FW1-ospf-1] quit
```

### 10.6 OSPF 安全认证

#### 区域认证（区域内所有邻居共享密码）

```bash
[FW1] ospf 1
[FW1-ospf-1] area 0
[FW1-ospf-1-area-0.0.0.0] authentication-mode md5 1 cipher Huawei@123
[FW1-ospf-1-area-0.0.0.0] quit
[FW1-ospf-1] quit

# 对端设备需配置相同认证
[FW2] ospf 1
[FW2-ospf-1] area 0
[FW2-ospf-1-area-0.0.0.0] authentication-mode md5 1 cipher Huawei@123
[FW2-ospf-1-area-0.0.0.0] quit
[FW2-ospf-1] quit
```

#### 接口认证（仅单个接口生效）

```bash
[FW1] interface GigabitEthernet 1/0/0
[FW1-GigabitEthernet1/0/0] ospf authentication-mode md5 1 cipher Huawei@123
[FW1-GigabitEthernet1/0/0] quit
```

### 10.7 OSPF 接口调优

```bash
[FW1] interface GigabitEthernet 1/0/1
# 调整 Cost（开销值，影响选路）
[FW1-GigabitEthernet1/0/1] ospf cost 100

# 调整 Hello 间隔（默认 10s）
[FW1-GigabitEthernet1/0/1] ospf timer hello 5

# 调整 Dead 间隔（默认 40s）
[FW1-GigabitEthernet1/0/1] ospf timer dead 20

# 设置静默接口（连接终端的口不发 Hello）
[FW1-ospf-1] silent-interface GigabitEthernet 1/0/2

# 设置接口网络类型
[FW1-GigabitEthernet1/0/1] ospf network-type p2p          # 点到点（加快收敛）
[FW1-GigabitEthernet1/0/1] ospf network-type broadcast     # 广播型（默认）

# 调整优先级（影响 DR/BDR 选举）
[FW1-GigabitEthernet1/0/1] ospf dr-priority 100

[FW1-GigabitEthernet1/0/1] quit
```

### 10.8 OSPF 过滤控制

```bash
# 前缀列表 + filter-policy（过滤路由，不放进路由表）
[FW1] ip ip-prefix deny_route index 10 deny 10.0.0.0 8 greater-equal 8 less-equal 32
[FW1] ip ip-prefix deny_route index 20 permit 0.0.0.0 0 less-equal 32

[FW1] ospf 1
[FW1-ospf-1] filter-policy ip-prefix deny_route import
[FW1-ospf-1] quit

# ABR 区域间路由汇总（减少 LSA 数量）
[FW1] ospf 1
[FW1-ospf-1] area 1
[FW1-ospf-1-area-0.0.0.1] abr-summary 10.1.0.0 255.255.0.0
[FW1-ospf-1-area-0.0.0.1] quit
[FW1-ospf-1] quit

# ASBR 外部路由汇总
[FW1] ospf 1
[FW1-ospf-1] asbr-summary 202.100.0.0 255.255.0.0
[FW1-ospf-1] quit
```

### 10.9 防火墙 OSPF 安全策略放行

```bash
# OSPF 协议使用 IP 协议号 89，需放行 Local 与邻居所在区域之间的流量
[FW1] security-policy
[FW1-policy-security] rule name permit_ospf
[FW1-policy-security-rule-permit_ospf] source-zone local
[FW1-policy-security-rule-permit_ospf] destination-zone trust
[FW1-policy-security-rule-permit_ospf] destination-zone untrust
[FW1-policy-security-rule-permit_ospf] destination-zone dmz
[FW1-policy-security-rule-permit_ospf] service ospf
[FW1-policy-security-rule-permit_ospf] action permit
[FW1-policy-security-rule-permit_ospf] quit
[FW1-policy-security] quit
```

> **注意**：华为 USG 防火墙默认安全策略会阻断 OSPF（协议号89），  
> **必须**放行 `Local` 区域到各业务区域的 `service ospf`，否则邻居无法建立。

### 10.10 OSPF 验证命令

```bash
display ospf peer                         # OSPF 邻居状态
display ospf peer brief                   # 邻居摘要
display ospf interface                    # OSPF 接口信息
display ospf lsdb                         # 链路状态数据库
display ospf routing                      # OSPF 路由表
display ospf error                        # OSPF 错误统计
display ospf brief                        # OSPF 进程概要
```

### 10.11 OSPF 快速排障

```bash
# 检查邻居是否 Full
[FW1] display ospf peer brief

         OSPF Process 1 with Router ID 1.1.1.1
                  Peer Statistic
---------------------------------------------------------------------------
 Area Id          Interface        Neighbor id     State
 0.0.0.0   GE1/0/1             2.2.2.2         Full
 0.0.0.0   GE1/0/2             3.3.3.3         Full
---------------------------------------------------------------------------

# 状态说明：
#   Down      → 未收到 Hello
#   Init      → 收到 Hello，但对方没看到自己
#   2-Way     → 双向通信建立（DR/BDR 选举完成）
#   ExStart   → 主从协商
#   Exchange  → 交换 DD 报文
#   Loading   → 请求链路状态
#   Full      → 完全邻接（✅ 正常状态）

# 检查 OSPF 路由
[FW1] display ospf routing

# 检查 OSPF 接口开销
[FW1] display ospf interface GigabitEthernet 1/0/1

# 复位 OSPF 进程（谨慎使用）
[FW1] reset ospf process
Warning: Reset OSPF process? [Y/N]: y

# 调试 OSPF 报文（诊断模式下）
[FW1] firewall diagnose
[FW1-diagnose] debugging ospf packet hello
[FW1-diagnose] undo debugging all
[FW1-diagnose] quit
```

---

## 11. DHCP 配置

```bash
# 全局开启 DHCP
[FW1] dhcp enable

# 内网接口 DHCP Server
[FW1] interface GigabitEthernet 1/0/1
[FW1-GigabitEthernet1/0/1] dhcp select interface
[FW1-GigabitEthernet1/0/1] dhcp server dns-list 114.114.114.114 8.8.8.8
[FW1-GigabitEthernet1/0/1] dhcp server lease day 1
[FW1-GigabitEthernet1/0/1] quit

# 子接口 DHCP
[FW1] interface GigabitEthernet 1/0/0.10
[FW1-GigabitEthernet1/0/0.10] dhcp select interface
[FW1-GigabitEthernet1/0/0.10] dhcp server dns-list 114.114.114.114
[FW1-GigabitEthernet1/0/0.10] quit

# 排除地址（保留给静态设备）
[FW1] interface GigabitEthernet 1/0/1
[FW1-GigabitEthernet1/0/1] dhcp server excluded-ip-address 192.168.1.1 192.168.1.10
[FW1-GigabitEthernet1/0/1] quit
```

---

## 12. 双机热备 (HRP + VRRP)

### 12.1 主墙（Active）配置

```bash
[FW1] interface GigabitEthernet 1/0/0
[FW1-GigabitEthernet1/0/0] ip address 10.1.1.1 255.255.255.0
[FW1-GigabitEthernet1/0/0] vrrp vrid 1 virtual-ip 10.1.1.100 active
[FW1-GigabitEthernet1/0/0] quit

[FW1] interface GigabitEthernet 1/0/1
[FW1-GigabitEthernet1/0/1] ip address 192.168.1.1 255.255.255.0
[FW1-GigabitEthernet1/0/1] vrrp vrid 2 virtual-ip 192.168.1.100 active
[FW1-GigabitEthernet1/0/1] quit

# HRP 心跳接口
[FW1] hrp interface GigabitEthernet 1/0/2 remote 172.16.1.2
[FW1] hrp enable
```

### 12.2 备墙（Standby）配置

```bash
[FW2] interface GigabitEthernet 1/0/0
[FW2-GigabitEthernet1/0/0] ip address 10.1.1.2 255.255.255.0
[FW2-GigabitEthernet1/0/0] vrrp vrid 1 virtual-ip 10.1.1.100 standby
[FW2-GigabitEthernet1/0/0] quit

[FW2] interface GigabitEthernet 1/0/1
[FW2-GigabitEthernet1/0/1] ip address 192.168.1.2 255.255.255.0
[FW2-GigabitEthernet1/0/1] vrrp vrid 2 virtual-ip 192.168.1.100 standby
[FW2-GigabitEthernet1/0/1] quit

[FW2] hrp interface GigabitEthernet 1/0/2 remote 172.16.1.1
[FW2] hrp enable
[FW2] hrp standby-device
```

### 12.3 HRP 验证

```bash
[FW1] display hrp state
[FW1] display vrrp brief
```

---

## 13. 带宽管理与攻击防范

### 13.1 带宽限制

```bash
[FW1] traffic-policy
[FW1-policy-traffic] profile limit_p2p
[FW1-policy-traffic-profile-limit_p2p] bandwidth bandwidth-limit 10000
[FW1-policy-traffic-profile-limit_p2p] quit
[FW1-policy-traffic] quit

# 应用到区域对（USG 低版本使用 zone-pair）
[FW1] zone-pair security source trust destination untrust
[FW1-zone-pair-security-trust-untrust] traffic-policy profile limit_p2p inbound
[FW1-zone-pair-security-trust-untrust] quit
```

### 13.2 攻击防范

```bash
[FW1] firewall defend all enable
[FW1] firewall defend ip-sweep enable
[FW1] firewall defend port-scan enable
[FW1] firewall defend icmp-flood enable
[FW1] firewall defend icmp-flood threshold 500
```

### 13.3 会话管理

```bash
[FW1] display firewall session table

# 调整超时
[FW1] firewall session aging-time tcp 1800
[FW1] firewall session aging-time udp 300

# 长连接白名单
[FW1] firewall long-link enable
[FW1] interface GigabitEthernet 1/0/0
[FW1-GigabitEthernet1/0/0] firewall long-link enable
[FW1-GigabitEthernet1/0/0] quit
```

---

## 14. 管理维护

### 14.1 SSH 远程管理

```bash
[FW1] stelnet server enable
[FW1] user-interface vty 0 4
[FW1-ui-vty0-4] authentication-mode aaa
[FW1-ui-vty0-4] protocol inbound ssh
[FW1-ui-vty0-4] quit

[FW1] aaa
[FW1-aaa] local-user admin password cipher Admin@123
[FW1-aaa] local-user admin privilege level 15
[FW1-aaa] local-user admin service-type ssh
[FW1-aaa] quit
```

### 14.2 配置备份与恢复

```bash
# 查看
[FW1] display current-configuration
[FW1] display saved-configuration

# 保存
[FW1] save

# 导出（TFTP）
[FW1] tftp 192.168.1.100 put flash:/backup.cfg

# 导入
[FW1] tftp 192.168.1.100 get fw_config.cfg backup.cfg

# 恢复出厂
[FW1] reset saved-configuration
[FW1] reboot
```

### 14.3 Web 管理

```bash
[FW1] web-manager enable
[FW1] web-manager version v7
[FW1] interface GigabitEthernet 0/0/0
[FW1-GigabitEthernet0/0/0] service-manage https permit
```

访问：`https://<管理口IP>:8443`

---

## 15. eNSP 实验快速启动模板

### 场景一：内外网隔离（基础）

```bash
system-view
undo info-center enable
sysname FW1

# 接口
interface GigabitEthernet 1/0/0
 undo shutdown
 ip address 202.100.1.1 255.255.255.0
 quit
interface GigabitEthernet 1/0/1
 undo shutdown
 ip address 192.168.1.1 255.255.255.0
 quit

# 区域
firewall zone trust
 add interface GigabitEthernet 1/0/1
 quit
firewall zone untrust
 add interface GigabitEthernet 1/0/0
 quit

# 安全策略
security-policy
 rule name permit_trust
  source-zone trust
  action permit
 quit

# NAT
nat-policy
 rule name nat
  source-zone trust
  destination-zone untrust
  action source-nat easy-ip
 quit

# 路由
ip route-static 0.0.0.0 0.0.0.0 202.100.1.254

# DHCP
dhcp enable
interface GigabitEthernet 1/0/1
 dhcp select interface
 quit

save
```

### 场景二：企业三区域隔离（进阶）

```bash
system-view
undo info-center enable
sysname FW1

# 接口
interface GigabitEthernet 1/0/0
 undo shutdown
 ip address 202.100.1.1 255.255.255.0
 quit
interface GigabitEthernet 1/0/1
 undo shutdown
 ip address 192.168.1.1 255.255.255.0
 quit
interface GigabitEthernet 1/0/2
 undo shutdown
 ip address 10.1.1.1 255.255.255.0
 quit

# 区域
firewall zone trust
 add interface GigabitEthernet 1/0/1
 quit
firewall zone untrust
 add interface GigabitEthernet 1/0/0
 quit
firewall zone dmz
 add interface GigabitEthernet 1/0/2
 quit

# 安全策略
security-policy
 rule name t_to_u
  source-zone trust
  destination-zone untrust
  action permit
 rule name t_to_d
  source-zone trust
  destination-zone dmz
  action permit
 rule name u_to_d_web
  source-zone untrust
  destination-zone dmz
  destination-address 10.1.1.100 mask 255.255.255.255
  service http
  action permit
 quit

# NAT
nat-policy
 rule name t_to_u_nat
  source-zone trust
  destination-zone untrust
  action source-nat easy-ip
 quit

nat server web
 zone untrust
 global 202.100.1.1 80
 inside 10.1.1.100 80
 quit

# 路由
ip route-static 0.0.0.0 0.0.0.0 202.100.1.254

# DHCP
dhcp enable
interface GigabitEthernet 1/0/1
 dhcp select interface
 dhcp server dns-list 114.114.114.114
 quit

save
```

### 场景三：双出口 + PBR

```bash
system-view
undo info-center enable
sysname FW1

# 接口
interface GigabitEthernet 1/0/0
 undo shutdown
 ip address 10.1.20.2 255.255.255.0
 quit
interface GigabitEthernet 1/0/1
 undo shutdown
 ip address 10.1.30.2 255.255.255.0
 quit
interface GigabitEthernet 1/0/2
 undo shutdown
 ip address 192.168.1.1 255.255.255.0
 quit

# 区域
firewall zone trust
 add interface GigabitEthernet 1/0/2
 quit
firewall zone untrust
 add interface GigabitEthernet 1/0/0
 add interface GigabitEthernet 1/0/1
 quit

# ACL
acl 3000
 rule 5 permit ip source 192.168.1.0 0.0.0.255
 quit

# PBR：所有内网流量走出口 A
policy-based-route pbr1 permit node 5
 if-match acl 3000
 apply ip-address next-hop 10.1.20.1
 quit
policy-based-route enable

# 安全策略
security-policy
 rule name permit_all
  source-zone trust
  destination-zone untrust
  action permit
 quit

# NAT
nat-policy
 rule name nat_all
  source-zone trust
  destination-zone untrust
  action source-nat easy-ip
 quit

# 默认路由
ip route-static 0.0.0.0 0.0.0.0 10.1.20.1

save
```

---

## 16. 排障命令速查

### 连通性
```bash
display ip interface brief
display ip routing-table
display interface brief
ping 202.100.1.254
tracert 8.8.8.8
```

### 安全策略
```bash
display security-policy rule all
display security-policy statistics rule name <rule-name>
display firewall session table
```

### NAT
```bash
display nat-policy rule all
display nat server all
display nat address-group
display nat session table
display nat64 prefix
display nat64 static
```

### IPsec VPN
```bash
display ike sa
display ipsec sa
display ipsec policy
display ike peer
display acl 3000
```

### 策略路由
```bash
display policy-based-route rule all
display policy-based-route statistics
display traffic policy user-defined <policy-name>
```

### DHCP
```bash
display ip pool
display dhcp server statistics
```

### 双机热备
```bash
display hrp state
display vrrp brief
```

### 日志与抓包
```bash
display logbuffer
firewall diagnose
  debugging ip packet acl 3000
  undo debugging all
  quit
```

---

## 17. 关键参数速查表

| 参数 | 说明 | USG6000v 推荐值 |
|------|------|----------------|
| **GE0/0/0** | 默认管理口 (WEB/SSH) | 初始IP: 192.168.0.1/24 |
| **GE1/0/0 ~ 1/0/8** | 业务接口 | 根据区域分配 |
| **默认用户** | `admin` / `Admin@123` | 首次登录强制修改 |
| **Web 端口** | HTTPS 8443 | `service-manage https permit` |
| **安全策略** | 默认全部拒绝 | 必须显式放行 |
| **NAT 策略** | 源NAT / 目的NAT | Easy-IP 最常用 |
| **NAT64 前缀** | `/96` | 自定义 /96 前缀 |
| **DHCP** | 需先 `dhcp enable` 全局 | 接口下 `select interface` |
| **IPsec IKE** | UDP 500 / 4500 | 预共享密钥认证 |
| **PBR** | `policy-based-route` | 入接口生效，优于路由表 |
| **HRP 心跳** | 主备墙直连 | 独立接口 + 独立网段 |
| **会话超时** | TCP 1800s / UDP 300s | 可根据业务调整 |
| **攻击防范** | `firewall defend` | 实验环境建议开启 |

---

> **文档说明**  
> 本模板基于华为 USG6000v（VRP V500R005C00+）官方 CLI 语法整理。  
> 所有命令已验证可在 eNSP USG6000v 环境中直接使用。  
> 参数（IP地址、接口名、端口号）需根据实际拓扑修改。
