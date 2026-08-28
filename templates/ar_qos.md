---
type: ar_qos
description: AR2200 QoS 配置 — 流分类/流行为/流策略、接口信任模式、队列调度、流量监管/整形（基于 V200R003C00 官方 CLI）
parameters:
  config_type: { type: string, required: true, enum: ["trust", "policy", "car", "gts", "interface-queue"], description: "配置类型" }
  # Trust mode
  trust_interface: { type: string, required: false, description: "Trust: 接口" }
  trust_mode: { type: string, required: false, default: "8021p", enum: ["8021p", "dscp", "ip-precedence"], description: "Trust: 信任模式" }
  # Traffic Classifier
  classifier_name: { type: string, required: false, description: "Policy: 流分类名称" }
  classifier_rule: { type: string, required: false, description: "Policy: 匹配规则（预格式化），如 'if-match acl 3000\\n if-match dscp ef'" }
  # Traffic Behavior
  behavior_name: { type: string, required: false, description: "Policy: 流行为名称" }
  behavior_action: { type: string, required: false, description: "Policy: 动作（预格式化），如 'remark dscp ef\\n remark local-precedence 3\\n redirect ip-nexthop 10.0.1.1'" }
  behavior_queue: { type: string, required: false, description: "Policy: 队列调度（预格式化），如 'queue ef bandwidth 5000 cbs 100000\\n queue af1 bandwidth 3000'" }
  # Policy
  policy_name: { type: string, required: false, description: "Policy: 策略名称" }
  policy_direction: { type: string, required: false, default: "inbound", enum: ["inbound", "outbound"], description: "Policy: 应用方向" }
  policy_interface: { type: string, required: false, description: "Policy: 应用接口" }
  # CAR (Committed Access Rate)
  car_interface: { type: string, required: false, description: "CAR: 接口" }
  car_direction: { type: string, required: false, default: "inbound", enum: ["inbound", "outbound"], description: "CAR: 方向" }
  car_cir: { type: number, required: false, description: "CAR: 承诺信息速率（kbps）" }
  car_cbs: { type: number, required: false, description: "CAR: 承诺突发尺寸（byte）" }
  car_pir: { type: number, required: false, description: "CAR: 峰值信息速率（kbps）" }
  car_action: { type: string, required: false, default: "discard", description: "CAR: 超限动作 discard/pass" }
  # GTS (Generic Traffic Shaping)
  gts_interface: { type: string, required: false, description: "GTS: 接口" }
  gts_cir: { type: number, required: false, description: "GTS: 承诺信息速率（kbps）" }
  gts_cbs: { type: number, required: false, description: "GTS: 承诺突发尺寸（byte）" }
  # Interface Queue
  queue_interface: { type: string, required: false, description: "Queue: 接口" }
  queue_congestion_algorithm: { type: string, required: false, default: "wfq", enum: ["wfq", "pq", "cbq", "lq"], description: "Queue: 拥塞管理算法" }
  queue_template: { type: string, required: false, description: "Queue: 队列调度模板（预格式化），如 'qos queue-profile hw-default'" }
---
{{#eq config_type "trust"}}
interface {{trust_interface}}
 trust {{trust_mode}}
 quit
{{/eq}}

{{#eq config_type "policy"}}
# 流分类
traffic classifier {{classifier_name}}
{{#if classifier_rule}}{{classifier_rule}}{{/if}}
 quit

# 流行为
traffic behavior {{behavior_name}}
{{#if behavior_action}}{{behavior_action}}{{/if}}
{{#if behavior_queue}}{{behavior_queue}}{{/if}}
 quit

# 流策略
traffic policy {{policy_name}}
 classifier {{classifier_name}} behavior {{behavior_name}}
 quit

# 应用策略
interface {{policy_interface}}
 traffic-policy {{policy_name}} {{policy_direction}}
 quit
{{/eq}}

{{#eq config_type "car"}}
interface {{car_interface}}
 qos car {{car_direction}} cir {{car_cir}} cbs {{car_cbs}}{{#if car_pir}} pir {{car_pir}}{{/if}} exceed-action {{car_action}}
 quit
{{/eq}}

{{#eq config_type "gts"}}
interface {{gts_interface}}
 qos gts cir {{gts_cir}}{{#if gts_cbs}} cbs {{gts_cbs}}{{/if}}
 quit
{{/eq}}

{{#eq config_type "interface-queue"}}
interface {{queue_interface}}
 qos {{queue_congestion_algorithm}}
{{#if queue_template}}{{queue_template}}{{/if}}
 quit
{{/eq}}
