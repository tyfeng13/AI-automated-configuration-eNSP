---
type: switch_security
description: S5700/S3700 二层安全配置 — 端口安全 + DHCP Snooping + IPSG + DAI（基于 V200R001C00 官方 CLI）
parameters:
  config_type: { type: string, required: true, enum: ["port-security", "dhcp-snooping"], description: "配置类型" }
  # Port Security
  port: { type: string, required: false, description: "端口安全: 接口名，如 GigabitEthernet0/0/1" }
  max_mac: { type: number, required: false, default: 1, description: "端口安全: 最大 MAC 数 (1-64)" }
  protect_action: { type: string, required: false, default: "protect", enum: ["protect", "restrict", "shutdown"], description: "端口安全: 超限保护动作" }
  sticky_mac: { type: boolean, required: false, default: false, description: "端口安全: 启用 Sticky MAC" }
  mac_addresses: { type: string, required: false, description: "端口安全: 静态安全 MAC（预格式化）" }
  aging_time: { type: number, required: false, description: "端口安全: MAC 老化时间（分钟）" }
  # DHCP Snooping
  enable_global: { type: boolean, required: false, default: true, description: "DHCP: 全局启用 DHCP Snooping" }
  trust_interfaces: { type: string, required: false, description: "DHCP: 信任接口（预格式化）" }
  enable_ipsg: { type: boolean, required: false, default: false, description: "DHCP: 启用 IP Source Guard" }
  enable_dai: { type: boolean, required: false, default: false, description: "DHCP: 启用 Dynamic ARP Inspection" }
  vlan_list: { type: string, required: false, description: "DHCP: 应用 VLAN（预格式化）" }
  rate_limit: { type: number, required: false, default: 100, description: "DHCP: 报文速率限制（pps）" }
  check_chaddr: { type: boolean, required: false, default: true, description: "DHCP: 检查 CHADDR 一致性" }
  alarm_threshold: { type: number, required: false, description: "DHCP: 告警阈值（pps）" }
  ipsg_interfaces: { type: string, required: false, description: "DHCP: IPSG 应用接口（预格式化）" }
  dai_interfaces: { type: string, required: false, description: "DHCP: DAI 应用接口（预格式化）" }
  vlan_ipsg: { type: string, required: false, description: "DHCP: VLAN IPSG（预格式化）" }
  vlan_dai: { type: string, required: false, description: "DHCP: VLAN DAI（预格式化）" }
---
{{#eq config_type "port-security"}}
interface {{port}}
 port-security enable
 port-security max-mac-num {{max_mac}}
 port-security protect-action {{protect_action}}
{{#if sticky_mac}} port-security mac-address sticky{{/if}}
{{#if aging_time}} port-security aging-time {{aging_time}}{{/if}}
{{#if mac_addresses}}{{mac_addresses}}{{/if}}
 quit
{{/eq}}

{{#eq config_type "dhcp-snooping"}}
{{#if enable_global}}dhcp snooping enable{{/if}}
{{#if check_chaddr}}dhcp snooping check chaddr enable{{/if}}
{{#if rate_limit}}dhcp snooping rate-limit {{rate_limit}}{{/if}}
{{#if alarm_threshold}}dhcp snooping alarm threshold {{alarm_threshold}}{{/if}}
{{#if trust_interfaces}}{{trust_interfaces}}{{/if}}
{{#if vlan_list}}{{vlan_list}}{{/if}}

{{#if enable_global}}
{{#if enable_ipsg}}
{{#if vlan_ipsg}}{{vlan_ipsg}}{{/if}}
{{#if ipsg_interfaces}}{{ipsg_interfaces}}{{/if}}
{{/if}}
{{#if enable_dai}}
{{#if vlan_dai}}{{vlan_dai}}{{/if}}
{{#if dai_interfaces}}{{dai_interfaces}}{{/if}}
{{/if}}
{{/if}}
{{/eq}}
