---
type: usg_interface
description: USG6000V 接口配置 —— IP 地址、服务管理、子接口、DHCP（适用于 USG 系列防火墙）
parameters:
  interface: { type: string, required: true, description: "接口名，如 GigabitEthernet1/0/0" }
  ip: { type: string, required: true, description: "IP 地址和掩码，如 10.0.0.1 255.255.255.0" }
  description: { type: string, required: false, description: "接口描述" }
  alias: { type: string, required: false, description: "接口别名，如 trust-uplink" }
  service_manage: { type: string, required: false, description: "服务管理命令（预格式化），如 'service-manage ping permit\\n service-manage ssh permit\\n service-manage http permit'" }
  dhcp_type: { type: string, required: false, enum: ["interface", "relay"], description: "DHCP 模式：interface（接口DHCP）、relay（中继）" }
  dhcp_relay_ip: { type: string, required: false, description: "DHCP 中继服务器 IP（dhcp_type=relay 时必填）" }
  sub_vlan: { type: number, required: false, description: "子接口 VLAN ID（不填则不创建子接口）" }
  mtu: { type: number, required: false, description: "MTU 值（默认 1500）" }
---

{{#if sub_vlan}}
interface {{interface}}.{{sub_vlan}}
 vlan-type dot1q {{sub_vlan}}
{{else}}
interface {{interface}}
{{/if}}
 undo shutdown
 ip address {{ip}}
{{#if description}} description {{description}}{{/if}}
{{#if alias}} alias {{alias}}{{/if}}
{{#if mtu}} mtu {{mtu}}{{/if}}
{{#if service_manage}}{{service_manage}}{{/if}}
{{#eq dhcp_type "interface"}} dhcp select interface{{/eq}}
{{#if dhcp_relay_ip}} dhcp relay server-ip {{dhcp_relay_ip}}{{/if}}
 quit
