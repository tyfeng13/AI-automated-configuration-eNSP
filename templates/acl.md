---
type: acl
description: ACL 访问控制列表配置 —— 编号 ACL + 规则 + 接口应用（适用于 S5700/S3700）
parameters:
  acl_number: { type: number, required: true, description: "ACL 编号：2000-2999(基本) / 3000-3999(高级)" }
  rule_commands: { type: string, required: true, description: "ACL 规则命令（预格式化），如 'rule 5 deny ip source 10.23.10.0 0.0.0.255 destination 192.168.1.0 0.0.0.255\\n rule 10 permit ip source any destination any'" }
  apply_interface: { type: string, required: false, description: "应用接口，如 'Vlanif10'" }
  apply_direction: { type: string, required: false, default: "inbound", enum: ["inbound", "outbound"], description: "应用方向" }
---

acl {{acl_number}}
{{rule_commands}}
 quit

{{#if apply_interface}}
interface {{apply_interface}}
 traffic-filter {{apply_direction}} acl {{acl_number}}
 quit
{{/if}}
