---
type: ar_route_policy
description: AR2220 Route-Policy 配置 — 条件匹配 + 属性设置，BGP/OSPF 路由控制（基于 V200R003C00 官方 CLI）
parameters:
  config_type: { type: string, required: true, enum: ["route-policy", "apply-community"], description: "配置类型" }
  # Route Policy
  policy_name: { type: string, required: true, description: "Route-Policy 名称" }
  policy_node: { type: number, required: false, default: 10, description: "节点号" }
  policy_action: { type: string, required: false, default: "permit", enum: ["permit", "deny"], description: "permit 或 deny" }
  if_match_configs: { type: string, required: false, description: "匹配条件（预格式化），如 'if-match acl 3000\\n if-match cost 10'" }
  apply_configs: { type: string, required: false, description: "属性设置（预格式化），如 'apply cost 20\\n apply tag 100\\n apply preference 200'" }
  # Community apply (apply-community only)
  bgp_as: { type: number, required: false, description: "apply-community: BGP AS 号" }
  peer_ip: { type: string, required: false, description: "apply-community: 对等体 IP" }
  community_configs: { type: string, required: false, description: "apply-community: Community 设置（预格式化），如 'apply community 100:1 additive'" }
---
{{#eq config_type "route-policy"}}
route-policy {{policy_name}} {{policy_action}} node {{policy_node}}
{{#if if_match_configs}}{{if_match_configs}}{{/if}}
{{#if apply_configs}}{{apply_configs}}{{/if}}
 quit
{{/eq}}

{{#eq config_type "apply-community"}}
route-policy {{policy_name}} {{policy_action}} node {{policy_node}}
{{#if if_match_configs}}{{if_match_configs}}{{/if}}
{{#if community_configs}}{{community_configs}}{{/if}}
 quit

bgp {{bgp_as}}
 peer {{peer_ip}} route-policy {{policy_name}} import
 peer {{peer_ip}} route-policy {{policy_name}} export
 quit
{{/eq}}
