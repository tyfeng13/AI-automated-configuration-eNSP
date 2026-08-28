---
type: fw_basic
description: USG6000V1 系统基础配置 — 设备名称、时区、标题横幅、Web/Console 超时、默认密码修改（基于 V500R005C10 官方 CLI）
parameters:
  sysname: { type: string, required: true, description: "设备主机名" }
  timezone: { type: string, required: false, default: "Asia/Shanghai", description: "时区名称" }
  timezone_offset: { type: string, required: false, default: "08:00:00", description: "时区偏移" }
  banner_text: { type: string, required: false, description: "登录横幅（单行文本）" }
  web_timeout: { type: number, required: false, default: 10, description: "Web 管理超时（分钟），0 为永不超时" }
  console_timeout: { type: number, required: false, default: 0, description: "Console 超时（分钟），0 为永不超时" }
  idle_timeout: { type: number, required: false, default: 10, description: "VTY 超时（分钟）" }
  dns_servers: { type: string, required: false, description: "DNS 服务器（预格式化），如 'dns server 114.114.114.114\\n dns server 8.8.8.8'" }
  ntp_server: { type: string, required: false, description: "NTP 服务器 IP" }
  ntp_source_interface: { type: string, required: false, description: "NTP 源接口，如 GigabitEthernet0/0/0" }
  info_center_enable: { type: boolean, required: false, default: true, description: "是否启用信息中心日志" }
  info_center_loghost: { type: string, required: false, description: "日志服务器 IP（支持 channel 4 log）" }
---
sysname {{sysname}}

clock timezone {{timezone}} add {{timezone_offset}}

{{#if dns_servers}}{{dns_servers}}{{/if}}

{{#if ntp_server}}
ntp-service unicast-server {{ntp_server}}
{{#if ntp_source_interface}}ntp-service source-interface {{ntp_source_interface}}{{/if}}
{{/if}}

{{#if banner_text}}
header login information "{{banner_text}}"
header shell information "{{banner_text}}"
{{/if}}

# Web 管理超时
web-manager timeout {{web_timeout}}

# Console 超时
user-interface console 0
 idle-timeout {{console_timeout}} 0
 quit

# VTY 超时
user-interface vty 0 4
 idle-timeout {{idle_timeout}} 0
 quit

{{#if info_center_enable}}
info-center enable
{{/if}}
{{#if info_center_loghost}}
info-center loghost {{info_center_loghost}}
{{/if}}
