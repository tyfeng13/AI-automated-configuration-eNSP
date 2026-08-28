---
type: eth_trunk
description: 链路聚合 Eth-Trunk 配置 —— 创建聚合接口（适用于 S5700/S3700，成员端口需另行绑定）
parameters:
  trunk_id: { type: number, required: true, description: "Eth-Trunk 编号 (0-63)" }
  port_type: { type: string, required: false, default: "trunk", enum: ["trunk", "access"], description: "端口模式" }
  allow_vlans: { type: string, required: false, default: "all", description: "Trunk 模式允许的 VLAN" }
  description: { type: string, required: false, description: "接口描述" }
  lacp_mode: { type: string, required: false, enum: ["active", "passive"], description: "LACP 模式（不填则为手工负载分担）" }
  member_commands: { type: string, required: false, description: "成员端口绑定命令（预格式化），如 'interface GigabitEthernet0/0/1\\n eth-trunk 1\\n quit'" }
---

interface Eth-Trunk {{trunk_id}}
{{#if description}} description {{description}}{{/if}}
 port link-type {{port_type}}
{{#eq port_type "trunk"}} port trunk allow-pass vlan {{allow_vlans}}{{/eq}}
{{#if lacp_mode}} mode lacp-{{lacp_mode}}{{/if}}
 quit

{{#if member_commands}}
{{member_commands}}
{{/if}}
