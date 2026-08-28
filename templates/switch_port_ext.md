---
type: switch_port_ext
description: S5700/S3700 端口扩展特性 — 端口隔离/风暴控制/环路检测/MAC 管理（基于 V200R001C00 官方 CLI）
parameters:
  config_type: { type: string, required: true, enum: ["port-isolate", "storm-control", "loopback-detect", "mac-manage"], description: "配置类型" }
  # Port Isolate
  isolate_interface: { type: string, required: false, description: "端口隔离: 接口名，如 GigabitEthernet0/0/1" }
  isolate_group: { type: number, required: false, default: 1, description: "端口隔离组 (1-2)" }
  # Storm Control
  storm_interface: { type: string, required: false, description: "风暴控制: 接口名" }
  storm_type: { type: string, required: false, default: "broadcast", enum: ["broadcast", "multicast", "unknown-unicast"], description: "风暴类型" }
  storm_cir: { type: number, required: false, default: 1000, description: "风暴控制承诺信息速率（kbps）" }
  storm_cbs: { type: number, required: false, default: 10000, description: "风暴控制承诺突发尺寸（byte）" }
  # Loopback Detect
  loopback_interface: { type: string, required: false, description: "环路检测: 接口名" }
  loopback_action: { type: string, required: false, default: "shutdown", enum: ["shutdown", "block", "nolearning"], description: "环路检测动作" }
  # MAC Aging
  mac_aging_time: { type: number, required: false, default: 300, description: "MAC 表老化时间（秒），0 为不老化" }
  static_mac_configs: { type: string, required: false, description: "静态/黑洞 MAC（预格式化），如 'mac-address static aaaa-bbbb-cccc GigabitEthernet0/0/1 vlan 10\\n mac-address blackhole aaaa-bbbb-dddd vlan 10'" }
---
{{#eq config_type "port-isolate"}}
interface {{isolate_interface}}
 port-isolate enable group {{isolate_group}}
 quit
{{/eq}}

{{#eq config_type "storm-control"}}
interface {{storm_interface}}
 storm-control {{storm_type}} cir {{storm_cir}} cbs {{storm_cbs}}
 quit
{{/eq}}

{{#eq config_type "loopback-detect"}}
interface {{loopback_interface}}
 loopback-detect enable
 loopback-detect action {{loopback_action}}
 quit
{{/eq}}

{{#eq config_type "mac-manage"}}
mac-address aging-time {{mac_aging_time}}
{{#if static_mac_configs}}{{static_mac_configs}}{{/if}}
{{/eq}}
