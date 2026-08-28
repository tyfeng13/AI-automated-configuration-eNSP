---
type: dhcp_pool
description: DHCP 全局地址池配置 —— 网段、网关、DNS、租期、Option（适用于 S5700/AR）
parameters:
  pool_name: { type: string, required: true, description: "地址池名称" }
  network: { type: string, required: true, description: "网段，如 '192.168.10.0'" }
  mask: { type: string, required: true, description: "掩码，如 '255.255.255.0'" }
  gateway: { type: string, required: true, description: "网关" }
  dns_list: { type: string, required: false, description: "DNS 列表（预格式化），如 'dns-list 114.114.114.114\\n dns-list 8.8.8.8'" }
  excluded: { type: string, required: false, description: "排除地址（预格式化），如 'excluded-ip-address 192.168.10.1\\n excluded-ip-address 192.168.10.254'" }
  lease_days: { type: number, required: false, default: 3, description: "租期天数" }
  option43: { type: string, required: false, description: "Option 43 十六进制值" }
  option66: { type: string, required: false, description: "Option 66 TFTP 服务器 IP" }
  domain_name: { type: string, required: false, description: "域名后缀" }
---

ip pool {{pool_name}}
 gateway-list {{gateway}}
 network {{network}} mask {{mask}}
{{#if dns_list}}{{dns_list}}{{/if}}
{{#if excluded}}{{excluded}}{{/if}}
 lease day {{lease_days}} hour 0 minute 0
{{#if option43}} option 43 hex {{option43}}{{/if}}
{{#if option66}} option 66 ip-address {{option66}}{{/if}}
{{#if domain_name}} domain-name {{domain_name}}{{/if}}
 quit
