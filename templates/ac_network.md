-- Active: 1778849695524@@127.0.0.1@3306
---
type: ac_network
description: AC6005 基础网络配置 — VLAN、VLANIF、DHCP、CAPWAP 源接口（基于 VRP 官方 CLI）
parameters:
  mgmt_vlan: { type: number, required: true, default: 100, description: "AP 管理 VLAN ID" }
  mgmt_ip: { type: string, required: true, description: "管理 VLANIF 地址和掩码，如 10.23.100.1 255.255.255.0" }
  service_vlan: { type: number, required: true, default: 101, description: "无线业务 VLAN ID" }
  service_ip: { type: string, required: true, description: "业务 VLANIF 地址和掩码，如 10.23.101.1 255.255.255.0" }
  uplink_interface: { type: string, required: true, default: "GigabitEthernet0/0/1", description: "上行接口名" }
  option43: { type: string, required: false, description: "Option 43 十六进制值（auto-computed from mgmt_ip）" }
---

# 全局启用 DHCP
dhcp enable

# 创建业务 VLAN
vlan batch {{mgmt_vlan}} {{service_vlan}}

# 配置上行接口（Trunk 透传管理 VLAN 和业务 VLAN）
interface {{uplink_interface}}
 undo shutdown
 port link-type trunk
 port trunk allow-pass vlan {{mgmt_vlan}} {{service_vlan}}
 quit

# 管理 VLANIF — AP 网关，DHCP 为 AP 分配管理地址
interface Vlanif {{mgmt_vlan}}
 ip address {{mgmt_ip}}
 dhcp select interface
{{#if option43}} dhcp server option 43 hex {{option43}}{{/if}}
 quit

# 业务 VLANIF — 无线用户网关，DHCP 为用户分配地址
interface Vlanif {{service_vlan}}
 ip address {{service_ip}}
 dhcp select interface
 quit

# CAPWAP 源接口 — AP 通过该接口发现并注册到 AC
capwap source interface vlanif {{mgmt_vlan}}
