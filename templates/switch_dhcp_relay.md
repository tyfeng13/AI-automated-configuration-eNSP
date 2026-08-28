---
type: switch_dhcp_relay
description: S5700/S3700/AR 接口 DHCP 服务 — VLANIF 接口 DHCP 服务器 / DHCP 中继（基于 V200R001C00 官方 CLI）
parameters:
  config_type: { type: string, required: true, enum: ["interface-dhcp", "relay"], description: "配置类型: interface-dhcp=接口 DHCP 服务器, relay=DHCP 中继" }
  # Common
  vlanif: { type: string, required: true, description: "VLANIF 接口名，如 'Vlanif10'" }
  lease_days: { type: number, required: false, default: 1, description: "租期天数" }
  # Interface DHCP
  dns_primary: { type: string, required: false, description: "interface-dhcp: 主 DNS，如 114.114.114.114" }
  dns_secondary: { type: string, required: false, description: "interface-dhcp: 备 DNS" }
  excluded_ip: { type: string, required: false, description: "interface-dhcp: 排除地址（预格式化），如 'dhcp server excluded-ip-address 192.168.10.1'" }
  option43: { type: string, required: false, description: "interface-dhcp: Option 43 十六进制值" }
  # DHCP Relay
  relay_server_ip: { type: string, required: false, description: "relay: DHCP 服务器 IP" }
---
{{#eq config_type "interface-dhcp"}}
interface {{vlanif}}
 dhcp select interface
 dhcp server lease day {{lease_days}} hour 0 minute 0
{{#if dns_primary}} dhcp server dns-list {{dns_primary}}{{/if}}
{{#if dns_secondary}} dhcp server dns-list {{dns_secondary}}{{/if}}
{{#if excluded_ip}}{{excluded_ip}}{{/if}}
{{#if option43}} dhcp server option 43 hex {{option43}}{{/if}}
 quit
{{/eq}}

{{#eq config_type "relay"}}
interface {{vlanif}}
 dhcp select relay
 dhcp relay server-ip {{relay_server_ip}}
 quit
{{/eq}}
