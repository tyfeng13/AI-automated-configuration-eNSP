---
type: usg_policy
description: USG6000V1 带宽与流量策略 — Bandwidth-Policy + Traffic-Policy（基于 V500R005C10 官方 CLI）
parameters:
  config_type: { type: string, required: true, enum: ["bandwidth", "traffic"], description: "配置类型: bandwidth=带宽策略, traffic=流量策略" }
  # Common
  policy_name: { type: string, required: true, description: "策略名称" }
  source_zone: { type: string, required: false, default: "trust", description: "源安全区域" }
  dest_zone: { type: string, required: false, default: "untrust", description: "目的安全区域" }
  source_address: { type: string, required: false, description: "源地址，如 192.168.1.0" }
  source_mask: { type: string, required: false, description: "源地址掩码，如 255.255.255.0" }
  dest_address: { type: string, required: false, description: "目的地址" }
  dest_mask: { type: string, required: false, description: "目的地址掩码" }
  user_name: { type: string, required: false, description: "用户" }
  # Bandwidth Policy
  bandwidth_up: { type: number, required: false, description: "bandwidth: 上行带宽（kbps）" }
  bandwidth_down: { type: number, required: false, description: "bandwidth: 下行带宽（kbps）" }
  bandwidth_direction: { type: string, required: false, default: "both", enum: ["inbound", "outbound", "both"], description: "bandwidth: 带宽限制方向" }
  # Traffic Policy (DSCP marking, priority, etc.)
  traffic_action: { type: string, required: false, enum: ["permit", "deny"], default: "permit", description: "traffic: 动作" }
  traffic_dscp: { type: number, required: false, description: "traffic: 标记 DSCP 值" }
  traffic_priority: { type: string, required: false, description: "traffic: 标记 802.1p 优先级" }
  traffic_bandwidth: { type: number, required: false, description: "traffic: 保证带宽（kbps）" }
  traffic_commands: { type: string, required: false, description: "traffic: 其他流量动作（预格式化），如 'redirect ip-nexthop 10.0.1.1'" }
---
{{#eq config_type "bandwidth"}}
bandwidth-policy
 rule name {{policy_name}}
  source-zone {{source_zone}}
  destination-zone {{dest_zone}}
{{#if source_address}}  source-address {{source_address}} mask {{source_mask}}{{/if}}
{{#if dest_address}}  destination-address {{dest_address}} mask {{dest_mask}}{{/if}}
{{#if user_name}}  user {{user_name}}{{/if}}
  bandwidth {{bandwidth_up}}{{#if bandwidth_down}} {{bandwidth_down}}{{/if}} direction {{bandwidth_direction}}
  quit
 quit
{{/eq}}

{{#eq config_type "traffic"}}
traffic-policy
 rule name {{policy_name}}
{{#if source_zone}}  source-zone {{source_zone}}{{/if}}
{{#if dest_zone}}  destination-zone {{dest_zone}}{{/if}}
{{#if source_address}}  source-address {{source_address}} mask {{source_mask}}{{/if}}
{{#if dest_address}}  destination-address {{dest_address}} mask {{dest_mask}}{{/if}}
  action {{traffic_action}}
{{#if traffic_dscp}}  dscp {{traffic_dscp}}{{/if}}
{{#if traffic_priority}}  priority {{traffic_priority}}{{/if}}
{{#if traffic_bandwidth}}  bandwidth {{traffic_bandwidth}}{{/if}}
{{#if traffic_commands}}{{traffic_commands}}{{/if}}
  quit
 quit
{{/eq}}
