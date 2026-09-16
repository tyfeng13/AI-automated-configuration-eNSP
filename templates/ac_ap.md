---
type: ac_ap
description: AC6005 AP 管理与射频配置 — AP 认证/添加/分组 + 射频模板/信道功率/调优/频谱分析（基于 V200R007C10 官方 CLI）
parameters:
  config_type: { type: string, required: true, enum: ["auth-mode", "add-ap", "ap-group", "radio-profile", "channel-power", "radio-optimize", "spectrum", "auto-ap"], description: "配置类型" }
  # AP Auth
  auth_mode: { type: string, required: false, default: "no-auth", enum: ["no-auth", "mac-auth", "sn-auth"], description: "AP 认证方式" }
  # Add AP
  ap_id: { type: number, required: false, description: "AP ID 编号" }
  ap_mac: { type: string, required: false, description: "AP MAC 地址，格式 xxxx-xxxx-xxxx" }
  ap_sn: { type: string, required: false, description: "AP 序列号" }
  ap_name: { type: string, required: false, description: "AP 名称" }
  ap_group_name: { type: string, required: false, description: "所属 AP 组" }
  ap_region: { type: string, required: false, description: "国家码，如 cn" }
  ap_position: { type: string, required: false, description: "物理位置" }
  # AP Group
  group_name: { type: string, required: false, description: "AP 组名" }
  group_reference_profiles: { type: string, required: false, description: "AP 组引用模板（预格式化）" }
  # Radio Profile
  radio_profile_name: { type: string, required: false, default: "default", description: "射频模板名" }
  radio_type: { type: string, required: false, enum: ["80211b", "80211g", "80211n", "80211ac"], description: "射频类型" }
  radio_bandwidth: { type: string, required: false, enum: ["20", "40", "80"], description: "信道带宽（MHz）" }
  radio_beacon_interval: { type: number, required: false, default: 100, description: "Beacon 间隔 (ms)" }
  radio_rts_threshold: { type: number, required: false, default: 2347, description: "RTS 阈值 (bytes)" }
  radio_frag_threshold: { type: number, required: false, default: 2346, description: "分片阈值 (bytes)" }
  radio_ampdu: { type: boolean, required: false, default: true, description: "A-MPDU 聚合" }
  radio_amsdu: { type: boolean, required: false, default: true, description: "A-MSDU 聚合" }
  radio_short_gi: { type: boolean, required: false, default: true, description: "短保护间隔" }
  radio_max_tx_rate: { type: number, required: false, description: "最大发送速率（Mbps）" }
  radio_preamble: { type: string, required: false, default: "short", enum: ["short", "long"], description: "前导码类型" }
  # Channel & Power
  radio_id: { type: number, required: false, default: 0, description: "射频 ID（0=2.4G, 1=5G）" }
  channel: { type: string, required: false, description: "信道编号或 auto" }
  power: { type: number, required: false, description: "发射功率（dBm）" }
  coverage_distance: { type: number, required: false, description: "覆盖距离（米）" }
  # Radio Optimization
  optimize_interval: { type: number, required: false, default: 3600, description: "调优间隔（秒），0 为禁用" }
  optimize_start_time: { type: string, required: false, description: "调优开始时间" }
  optimize_avoid_interference: { type: boolean, required: false, default: true, description: "干扰规避" }
  optimize_avoid_noise: { type: boolean, required: false, default: true, description: "噪声规避" }
  optimize_channel_selection: { type: string, required: false, default: "auto", enum: ["auto", "manual"], description: "信道选择策略" }
  optimize_power_max: { type: number, required: false, default: 20, description: "最大功率（dBm）" }
  optimize_power_min: { type: number, required: false, default: 10, description: "最小功率（dBm）" }
  # Spectrum
  spectrum_radio: { type: number, required: false, description: "频谱分析射频 ID" }
---
{{#eq config_type "auth-mode"}}
wlan
 ap auth-mode {{auth_mode}}
 quit
{{/eq}}

{{#eq config_type "add-ap"}}
wlan
 ap-id {{ap_id}}{{#if ap_type_id}} type-id {{ap_type_id}}{{/if}} ap-mac {{ap_mac}}{{#if ap_sn}} ap-sn {{ap_sn}}{{/if}}
{{#if ap_name}}  ap-name {{ap_name}}{{/if}}
{{#if ap_group_name}}  ap-group {{ap_group_name}}{{/if}}
{{#if ap_region}}  regulatory-domain-profile {{ap_region}}{{/if}}
{{#if ap_position}}  ap-position {{ap_position}}{{/if}}
 quit
{{/eq}}

{{#eq config_type "ap-group"}}
wlan
 ap-group name {{group_name}}
{{#if group_reference_profiles}}{{group_reference_profiles}}{{/if}}
 quit
{{/eq}}

{{#eq config_type "auto-ap"}}
wlan
 ap auth-mode mac-auth
 ap-confirm all
 quit
{{/eq}}

{{#eq config_type "radio-profile"}}
wlan
 radio-profile name {{radio_profile_name}}
{{#if radio_type}}  {{radio_type}}{{/if}}
{{#if radio_bandwidth}}  radio {{radio_bandwidth}}{{/if}}
{{#if radio_beacon_interval}}  beacon-interval {{radio_beacon_interval}}{{/if}}
{{#if radio_rts_threshold}}  rts-cts-threshold {{radio_rts_threshold}}{{/if}}
{{#if radio_frag_threshold}}  fragmentation-threshold {{radio_frag_threshold}}{{/if}}
{{#if radio_preamble}}  preamble {{radio_preamble}}{{/if}}
{{#if radio_ampdu}}  ampdu enable{{/if}}
{{#if radio_amsdu}}  amsdu enable{{/if}}
{{#if radio_short_gi}}  short-gi enable{{/if}}
{{#if radio_max_tx_rate}}  max-rate {{radio_max_tx_rate}}{{/if}}
 quit
{{/eq}}

{{#eq config_type "channel-power"}}
wlan
 ap-id {{ap_id}}
 radio {{radio_id}}
{{#if channel}}
{{#eq channel "auto"}}
  calibrate auto-channel-select
{{else}}
  channel {{channel}}
{{/eq}}
{{/if}}
{{#if power}}  power {{power}}{{/if}}
{{#if coverage_distance}}  coverage distance {{coverage_distance}}{{/if}}
 quit
{{/eq}}

{{#eq config_type "radio-optimize"}}
wlan
 radio-optimize-profile name default
{{#if optimize_interval}}  optimize-interval {{optimize_interval}}{{/if}}
{{#if optimize_start_time}}  optimize-start-time {{optimize_start_time}}{{/if}}
{{#if optimize_avoid_interference}}  avoid-interference enable{{/if}}
{{#if optimize_avoid_noise}}  avoid-noise enable{{/if}}
  channel-select {{optimize_channel_selection}}
  max-power {{optimize_power_max}}
  min-power {{optimize_power_min}}
 quit
{{/eq}}

{{#eq config_type "spectrum"}}
wlan
 ap-id {{ap_id}}
 radio {{spectrum_radio}}
  spectrum-analysis enable
  quit
 quit
{{/eq}}
