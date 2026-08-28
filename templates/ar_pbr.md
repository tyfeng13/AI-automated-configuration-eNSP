---
type: ar_pbr
description: AR2220 策略路由 PBR — 本地策略定义 + 接口应用，多出口选路（基于 V200R003C00 官方 CLI）
parameters:
  pbr_name: { type: string, required: true, description: "策略路由名" }
  pbr_node: { type: number, required: false, default: 10, description: "策略节点 (5-65535)" }
  pbr_action: { type: string, required: false, default: "permit", enum: ["permit", "deny"], description: "策略动作" }
  acl_number: { type: number, required: true, description: "匹配 ACL 编号" }
  apply_next_hop: { type: string, required: false, description: "下一跳 IP" }
  apply_output_interface: { type: string, required: false, description: "出接口名（与 next-hop 二选一或组合），如 'GigabitEthernet0/0/1'" }
  apply_dscp: { type: string, required: false, description: "DSCP 标记" }
  apply_priority: { type: number, required: false, description: "本地优先级" }
  # Application
  apply_interface: { type: string, required: true, description: "应用 PBR 的入接口" }
---
policy-based-route {{pbr_name}} {{pbr_action}} node {{pbr_node}}
 if-match acl {{acl_number}}
{{#if apply_next_hop}} apply ip-address next-hop {{apply_next_hop}}{{/if}}
{{#if apply_output_interface}} apply output-interface {{apply_output_interface}}{{/if}}
{{#if apply_dscp}} apply dscp {{apply_dscp}}{{/if}}
{{#if apply_priority}} apply local-precedence {{apply_priority}}{{/if}}
 quit

interface {{apply_interface}}
 ip policy-based-route {{pbr_name}}
 quit
