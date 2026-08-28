---
type: ntp
description: NTP 时间同步配置 —— 客户端模式 / 服务器模式（适用于 S5700/S3700/AR/AC）
parameters:
  ntp_mode: { type: string, required: true, enum: ["client", "server", "master"], description: "NTP 模式：client（向服务器同步）、server（允许其他设备同步）、master（本地时钟作为主时钟）" }
  server_ip: { type: string, required: false, description: "Client: NTP 服务器 IP 地址" }
  server_stratum: { type: number, required: false, default: 2, description: "Master: 本地时钟层数 (1-15)" }
  auth_key_id: { type: number, required: false, description: "认证密钥 ID（可选）" }
  auth_key_value: { type: string, required: false, description: "认证密钥值（可选）" }
  source_interface: { type: string, required: false, description: "源接口，如 'Vlanif100'" }
  set_timezone: { type: boolean, required: false, default: false, description: "是否设置时区 Asia/Shanghai（其他模板已设时区时请保持 false 避免重复）" }
---

{{#eq ntp_mode "client"}}
ntp-service unicast-server {{server_ip}}
{{/eq}}

{{#eq ntp_mode "server"}}
ntp-service enable
ntp-service multicast-server
{{/eq}}

{{#eq ntp_mode "master"}}
ntp-service enable
ntp-service refclock-master {{server_stratum}}
{{/eq}}

{{#if source_interface}}
ntp-service source-interface {{source_interface}}
{{/if}}

{{#if auth_key_id}}
ntp-service authentication-keyid {{auth_key_id}} authentication-mode md5 {{auth_key_value}}
ntp-service reliable authentication-keyid {{auth_key_id}}
ntp-service authenticate
{{/if}}

{{#if set_timezone}}clock timezone Asia/Shanghai add 08:00:00{{/if}}
