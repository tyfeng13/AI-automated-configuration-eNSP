---
type: stp
description: 生成树配置 — STP/RSTP/MSTP 模式、优先级、MSTP 域/实例-VLAN 映射（适用于 S5700/S3700）
parameters:
  config_type: { type: string, required: true, enum: ["basic", "mstp"], description: "配置类型: basic=模式+优先级, mstp=域配置+实例映射" }
  # Basic
  mode: { type: string, required: false, enum: ["stp", "rstp", "mstp"], description: "生成树模式（basic 模式必填）" }
  priority: { type: number, required: false, default: 32768, description: "优先级（步长 4096），basic 模式全局优先级 / mstp 模式实例 0 优先级" }
  # MSTP Domain
  region_name: { type: string, required: false, default: "RG1", description: "MSTP 域名" }
  revision: { type: number, required: false, default: 0, description: "修订级别" }
  instance1_vlans: { type: string, required: false, description: "实例 1 映射的 VLAN，如 '10,20'" }
  instance2_vlans: { type: string, required: false, description: "实例 2 映射的 VLAN" }
  instance3_vlans: { type: string, required: false, description: "实例 3 映射的 VLAN" }
  instance4_vlans: { type: string, required: false, description: "实例 4 映射的 VLAN" }
  priority_instance1: { type: number, required: false, default: 8192, description: "实例 1 优先级（步长 4096）" }
  priority_instance2: { type: number, required: false, default: 8192, description: "实例 2 优先级" }
  priority_instance3: { type: number, required: false, default: 8192, description: "实例 3 优先级" }
  priority_instance4: { type: number, required: false, default: 8192, description: "实例 4 优先级" }
---
{{#eq config_type "basic"}}
stp mode {{mode}}
stp priority {{priority}}
{{/eq}}

{{#eq config_type "mstp"}}
stp mode mstp
stp region-configuration
 region-name {{region_name}}
 revision-level {{revision}}
{{#if instance1_vlans}} instance 1 vlan {{instance1_vlans}}{{/if}}
{{#if instance2_vlans}} instance 2 vlan {{instance2_vlans}}{{/if}}
{{#if instance3_vlans}} instance 3 vlan {{instance3_vlans}}{{/if}}
{{#if instance4_vlans}} instance 4 vlan {{instance4_vlans}}{{/if}}
 active region-configuration
 quit

stp instance 1 priority {{priority_instance1}}
stp instance 2 priority {{priority_instance2}}
stp instance 3 priority {{priority_instance3}}
stp instance 4 priority {{priority_instance4}}
stp priority {{priority}}
stp enable
{{/eq}}
