---
type: switch_mirror
description: S5700/S3700 端口镜像配置 — 本地镜像（基于 V200R001C00 官方 CLI）
parameters:
  config_type: { type: string, required: true, enum: ["local", "remove"], description: "配置类型: local=本地端口镜像, remove=取消/清理" }
  # Common
  observe_port: { type: number, required: false, description: "观察端口索引 (1-4)，如 1" }
  observe_interface: { type: string, required: false, description: "观察端口接口名，如 'GigabitEthernet0/0/24'" }
  # Mirror ports
  mirror_ports: { type: string, required: false, description: "镜像源端口及方向（预格式化），如 'interface GigabitEthernet0/0/1\\n port-mirroring to observe-port 1 both\\n quit'" }
  mirroring_group_id: { type: number, required: false, default: 1, description: "镜像组 ID" }
  mirroring_group_ports: { type: string, required: false, description: "镜像组端口（预格式化），如 'mirroring-group 1 mirroring-port GigabitEthernet0/0/1 both\\n mirroring-group 1 mirroring-port GigabitEthernet0/0/2 inbound'" }
---
{{#eq config_type "local"}}
observe-port {{observe_port}} interface {{observe_interface}}
{{#if mirror_ports}}{{mirror_ports}}{{/if}}
{{#if mirroring_group_ports}}{{mirroring_group_ports}}{{/if}}
{{/eq}}

{{#eq config_type "remove"}}
undo observe-port {{observe_port}}
{{/eq}}
