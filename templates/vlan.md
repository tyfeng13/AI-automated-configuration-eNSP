---
type: vlan
description: VLAN 配置 — 批量创建 + 端口链路类型（Access/Trunk/Hybrid），适用于 S5700/S3700/AC6005
parameters:
  config_type: { type: string, required: true, enum: ["create", "port"], description: "配置类型: create=批量创建, port=端口模式设置" }
  # Create
  vlan_ids: { type: string, required: true, description: "VLAN ID 列表，如 '10,20,30' 或 '10 to 20'（create 模式）或单个 ID（port 模式）" }
  vlan_names: { type: string, required: false, description: "VLAN 命名（预格式化），如 'vlan 10\\n name YunWei\\n quit\\n vlan 20\\n name CaiWu\\n quit'" }
  # Port
  port: { type: string, required: false, description: "接口名，如 GigabitEthernet0/0/1（port 模式必填）" }
  mode: { type: string, required: false, enum: ["access", "trunk", "hybrid"], description: "端口链路类型（port 模式必填）" }
  pvid: { type: number, required: false, description: "Access 的默认 VLAN / Hybrid 的 PVID" }
  trunk_pvid: { type: number, required: false, description: "Trunk 端口的默认 VLAN" }
  trunk_allow_vlan: { type: string, required: false, description: "Trunk 允许通过的 VLAN 列表，如 '100,200-300'" }
  hybrid_untagged_vlan: { type: string, required: false, description: "Hybrid 模式下去标签的 VLAN 列表" }
  hybrid_tagged_vlan: { type: string, required: false, description: "Hybrid 模式下保留标签的 VLAN 列表" }
---
{{#eq config_type "create"}}
vlan batch {{vlan_ids}}
{{#if vlan_names}}
{{vlan_names}}
{{/if}}
{{/eq}}

{{#eq config_type "port"}}
vlan batch {{vlan_ids}}

interface {{port}}
 undo shutdown
 port link-type {{mode}}

{{#eq mode "access"}}
{{#if pvid}} port default vlan {{pvid}}{{/if}}
{{/eq}}
{{#eq mode "trunk"}}
{{#if trunk_pvid}} port trunk pvid vlan {{trunk_pvid}}{{/if}}
{{#if trunk_allow_vlan}} port trunk allow-pass vlan {{trunk_allow_vlan}}{{/if}}
{{/eq}}
{{#eq mode "hybrid"}}
{{#if pvid}} port hybrid pvid vlan {{pvid}}{{/if}}
{{#if hybrid_untagged_vlan}} port hybrid untagged vlan {{hybrid_untagged_vlan}}{{/if}}
{{#if hybrid_tagged_vlan}} port hybrid tagged vlan {{hybrid_tagged_vlan}}{{/if}}
{{/eq}}
 quit
{{/eq}}
