---
type: ac_wlan
description: AC6005 无线业务全配置 — SSID/安全/VAP/AP 组绑定 + 负载均衡/频段引导/WIDS/限速/WMM（基于 V200R007C10 官方 CLI）
parameters:
  config_type: { type: string, required: true, enum: ["basic", "load-balance", "sticky", "band-steer", "wids", "rate-limit", "wmm"], description: "配置类型" }
  # Basic WLAN
  ssid: { type: string, required: false, description: "无线 SSID" }
  password: { type: string, required: false, description: "WPA2-PSK 密码" }
  service_vlan: { type: number, required: false, description: "业务 VLAN ID" }
  auth_mode: { type: string, required: false, default: "no-auth", enum: ["no-auth", "mac-auth", "sn-auth"], description: "AP 认证方式" }
  ap_group: { type: string, required: false, default: "default", description: "AP 组名" }
  ssid_profile_name: { type: string, required: false, default: "wlan-ssid", description: "SSID 模板名" }
  security_profile_name: { type: string, required: false, default: "wlan-security", description: "安全模板名" }
  vap_profile_name: { type: string, required: false, default: "wlan-vap", description: "VAP 模板名" }
  # Load Balance
  load_balance_group: { type: string, required: false, default: "default", description: "负载均衡组名" }
  load_gap: { type: number, required: false, default: 5, description: "负载差值" }
  load_max_sta: { type: number, required: false, default: 40, description: "单射频最大 STA" }
  load_start: { type: number, required: false, default: 10, description: "开始均衡 STA 阈值" }
  load_interval: { type: number, required: false, default: 30, description: "检查间隔（秒）" }
  # Sticky Association
  sticky_value: { type: number, required: false, default: 20, description: "粘性阈值（RSSI 差值 dB）" }
  # Band Steering
  band_steer_rssi: { type: number, required: false, default: 20, description: "5G 引导 RSSI 阈值" }
  # WIDS
  wids_attack_detect: { type: string, required: false, description: "WIDS 攻击检测（预格式化）" }
  wids_attack_action: { type: string, required: false, default: "alarm", description: "WIDS 攻击动作 alarm/block" }
  wids_blacklist_time: { type: number, required: false, default: 3600, description: "WIDS 黑名单超时（秒）" }
  # Rate Limit
  rate_limit_profile: { type: string, required: false, default: "default", description: "限速模板名" }
  rate_per_sta_up: { type: number, required: false, description: "每用户上行限速（kbps）" }
  rate_per_sta_down: { type: number, required: false, description: "每用户下行限速（kbps）" }
  rate_per_radio_up: { type: number, required: false, description: "每射频上行限速（kbps）" }
  rate_per_radio_down: { type: number, required: false, description: "每射频下行限速（kbps）" }
  rate_ssid_name: { type: string, required: false, description: "限速 VAP 名称" }
  # WMM
  wmm_profile_name: { type: string, required: false, description: "WMM 模板名" }
  wmm_edca_voice: { type: string, required: false, description: "WMM 语音 EDCA 参数" }
  wmm_edca_video: { type: string, required: false, description: "WMM 视频 EDCA 参数" }
  wmm_edca_best: { type: string, required: false, description: "WMM 尽力而为 EDCA 参数" }
  wmm_edca_background: { type: string, required: false, description: "WMM 背景 EDCA 参数" }
---
{{#eq config_type "basic"}}
wlan
 ap auth-mode {{auth_mode}}

 regulatory-domain-profile name default
  country-code cn
  quit

 ap-group name {{ap_group}}
  regulatory-domain-profile default
  quit

 ssid-profile name {{ssid_profile_name}}
  ssid {{ssid}}
  quit

 security-profile name {{security_profile_name}}
  security wpa2 psk pass-phrase {{password}} aes
  quit

 vap-profile name {{vap_profile_name}}
  forward-mode direct-forward
  service-vlan vlan-id {{service_vlan}}
  ssid-profile {{ssid_profile_name}}
  security-profile {{security_profile_name}}
  quit

 ap-group name {{ap_group}}
  vap-profile {{vap_profile_name}} wlan 1 radio all
  quit
quit
{{/eq}}

{{#eq config_type "load-balance"}}
wlan
 load-balance-profile name {{load_balance_group}}
  load-balance gap {{load_gap}}
  load-balance start-threshold {{load_start}}
  max-sta-number {{load_max_sta}}
  check-interval {{load_interval}}
  quit
 quit
{{/eq}}

{{#eq config_type "sticky"}}
wlan
 sticky-association-profile name default
  signal-difference {{sticky_value}}
  quit
 quit
{{/eq}}

{{#eq config_type "band-steer"}}
wlan
 band-steer-profile name default
  band-steer enable
  rssi-threshold {{band_steer_rssi}}
  quit
 quit
{{/eq}}

{{#eq config_type "wids"}}
wlan
 wids-profile name default
{{#if wids_attack_detect}}{{wids_attack_detect}}{{/if}}
  attack-action {{wids_attack_action}}
  quit
 wids-spoof-mac-profile name default
  spoof-mac-oui enable
  quit
 quit
{{/eq}}

{{#eq config_type "rate-limit"}}
wlan
 traffic-profile name {{rate_limit_profile}}
{{#if rate_per_sta_up}}  client rate-limit up {{rate_per_sta_up}}{{/if}}
{{#if rate_per_sta_down}}  client rate-limit down {{rate_per_sta_down}}{{/if}}
{{#if rate_per_radio_up}}  radio rate-limit up {{rate_per_radio_up}}{{/if}}
{{#if rate_per_radio_down}}  radio rate-limit down {{rate_per_radio_down}}{{/if}}
  quit
 quit

{{#if rate_ssid_name}}
wlan
 vap-profile name {{rate_ssid_name}}
  traffic-profile {{rate_limit_profile}}
  quit
 quit
{{/if}}
{{/eq}}

{{#eq config_type "wmm"}}
{{#if wmm_profile_name}}
wlan
 wmm-profile name {{wmm_profile_name}}
{{#if wmm_edca_voice}}  {{wmm_edca_voice}}{{/if}}
{{#if wmm_edca_video}}  {{wmm_edca_video}}{{/if}}
{{#if wmm_edca_best}}  {{wmm_edca_best}}{{/if}}
{{#if wmm_edca_background}}  {{wmm_edca_background}}{{/if}}
  quit
 quit

wlan
 radio-profile name default
  wmm-profile {{wmm_profile_name}}
  quit
 quit
{{/if}}
{{/eq}}
