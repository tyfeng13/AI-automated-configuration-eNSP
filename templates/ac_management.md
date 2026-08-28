---
type: ac_management
description: AC6005 管理扩展 — MAC 黑白名单 / Portal 认证 / AP 升级 / SNMP（基于 V200R007C10 官方 CLI）
parameters:
  config_type: { type: string, required: true, enum: ["mac-filter", "portal", "ap-update", "snmp"], description: "配置类型" }
  # MAC Filter whitelist/blacklist
  filter_type: { type: string, required: false, default: "blacklist", enum: ["whitelist", "blacklist"], description: "mac-filter: 白名单或黑名单" }
  filter_macs: { type: string, required: false, description: "mac-filter: MAC 地址列表（预格式化），如 'sta-mac blacklist aaaa-bbbb-cccc\\n sta-mac blacklist dddd-eeee-ffff'" }
  # Portal
  portal_server_name: { type: string, required: false, default: "portal1", description: "portal: Portal 服务器模板名" }
  portal_server_ip: { type: string, required: false, description: "portal: Portal 服务器 IP" }
  portal_server_port: { type: number, required: false, default: 50200, description: "portal: Portal 服务器端口" }
  portal_shared_key: { type: string, required: false, description: "portal: Portal 共享密钥" }
  portal_auth_server: { type: string, required: false, description: "portal: RADIUS 认证模板名" }
  portal_profile_name: { type: string, required: false, default: "portal-profile", description: "portal: Portal 模板名" }
  portal_ap_group: { type: string, required: false, default: "default", description: "portal: 应用 AP 组" }
  portal_wlan_id: { type: number, required: false, default: 1, description: "portal: 无线 ID" }
  # AP Update
  update_server_ip: { type: string, required: false, description: "ap-update: TFTP/FTP 服务器 IP" }
  update_ftp_user: { type: string, required: false, default: "admin", description: "ap-update: FTP 用户名" }
  update_ftp_password: { type: string, required: false, description: "ap-update: FTP 密码" }
  update_mode: { type: string, required: false, default: "immediate", enum: ["immediate", "auto"], description: "ap-update: 更新模式" }
  update_ap_group: { type: string, required: false, description: "ap-update: 更新目标 AP 组（不填则更新所有 AP）" }
  # SNMP
  snmp_contact: { type: string, required: false, default: "admin@example.com", description: "SNMP: 联系人" }
  snmp_location: { type: string, required: false, description: "SNMP: 位置" }
  ro_community: { type: string, required: false, default: "public", description: "SNMP: 只读团体名" }
  rw_community: { type: string, required: false, default: "private", description: "SNMP: 读写团体名" }
  snmp_acl: { type: number, required: false, description: "SNMP: ACL 绑定" }
  trap_target: { type: string, required: false, description: "SNMP: Trap 目标 NMS IP" }
  trap_source: { type: string, required: false, description: "SNMP: Trap 源接口，如 Vlanif100" }
---
{{#eq config_type "mac-filter"}}
wlan
{{#if filter_macs}}{{filter_macs}}{{/if}}
{{#eq filter_type "whitelist"}} sta-mac whitelist enable{{/eq}}
 quit
{{/eq}}

{{#eq config_type "portal"}}
wlan
 portal-server name {{portal_server_name}}
  ip {{portal_server_ip}} port {{portal_server_port}}
{{#if portal_shared_key}}  key {{portal_shared_key}}{{/if}}
{{#if portal_auth_server}}  auth-server {{portal_auth_server}}{{/if}}
  quit

 portal-profile name {{portal_profile_name}}
  portal-server {{portal_server_name}}
  quit

 ap-group name {{portal_ap_group}}
  portal-profile {{portal_profile_name}} wlan {{portal_wlan_id}}
  quit
 quit
{{/eq}}

{{#eq config_type "ap-update"}}
wlan
 ap update ftp-mode ftp
 ap update server ip {{update_server_ip}}
{{#if update_ftp_user}} ap update user {{update_ftp_user}} password {{update_ftp_password}}{{/if}}
 ap update mode {{update_mode}}
{{#if update_ap_group}} ap update ap-group {{update_ap_group}}
{{#else}} ap update all
{{/if}}
 quit
{{/eq}}

{{#eq config_type "snmp"}}
snmp-agent
snmp-agent sys-info contact {{snmp_contact}}
{{#if snmp_location}}snmp-agent sys-info location {{snmp_location}}{{/if}}
snmp-agent sys-info version v2c v3
snmp-agent community read {{ro_community}}{{#if snmp_acl}} acl {{snmp_acl}}{{/if}}
snmp-agent community write {{rw_community}}{{#if snmp_acl}} acl {{snmp_acl}}{{/if}}
{{#if trap_target}}
snmp-agent trap enable
{{#if trap_source}}snmp-agent trap source {{trap_source}}{{/if}}
snmp-agent target-host trap address udp-domain {{trap_target}} params securityname {{ro_community}}
{{/if}}
{{/eq}}
