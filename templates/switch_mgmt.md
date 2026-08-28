---
type: switch_mgmt
description: S5700/S3700 管理与监控配置 — SSH/Console/Web 管理、SNMP v2c/v3/Trap、LLDP 拓扑发现（基于 V200R001C00 官方 CLI）
parameters:
  config_type: { type: string, required: true, enum: ["ssh", "console", "web", "all", "snmp-v2c", "snmp-v3", "snmp-trap", "lldp"], description: "配置类型" }
  # SSH
  ssh_user: { type: string, required: false, description: "SSH: 用户名" }
  ssh_password: { type: string, required: false, description: "SSH: 密码" }
  ssh_auth_type: { type: string, required: false, default: "password", enum: ["password", "rsa", "all"], description: "SSH: 认证类型" }
  ssh_service_type: { type: string, required: false, default: "stelnet", description: "SSH: 服务类型 stelnet/sftp/all" }
  ssh_user_level: { type: number, required: false, default: 3, description: "SSH: 用户级别 (0-15)" }
  # Console
  console_password: { type: string, required: false, description: "Console: 密码" }
  console_level: { type: number, required: false, default: 15, description: "Console: 用户级别" }
  # VTY
  vty_password: { type: string, required: false, description: "VTY: 密码" }
  vty_level: { type: number, required: false, default: 15, description: "VTY: 用户级别" }
  vty_protocol: { type: string, required: false, default: "all", enum: ["ssh", "telnet", "all"], description: "VTY: 入站协议" }
  # Management ACL
  mgmt_acl: { type: number, required: false, description: "管理 ACL 号（2000-2999）" }
  mgmt_acl_rules: { type: string, required: false, description: "管理 ACL 规则（预格式化）" }
  # Web
  web_https_enable: { type: boolean, required: false, default: false, description: "启用 Web/HTTPS" }
  web_https_port: { type: number, required: false, default: 443, description: "HTTPS 端口" }
  # SNMP common
  sys_contact: { type: string, required: false, default: "admin@example.com", description: "设备联系人" }
  sys_location: { type: string, required: false, description: "设备位置" }
  # SNMP v2c
  ro_community: { type: string, required: false, default: "public", description: "SNMP: 只读团体名" }
  rw_community: { type: string, required: false, default: "private", description: "SNMP: 读写团体名" }
  community_acl: { type: number, required: false, description: "SNMP: 团体名 ACL" }
  # SNMP v3
  v3_user: { type: string, required: false, description: "SNMPv3: 用户名" }
  v3_auth_protocol: { type: string, required: false, default: "sha", enum: ["sha", "md5", "none"], description: "SNMPv3: 认证协议" }
  v3_auth_password: { type: string, required: false, description: "SNMPv3: 认证密码" }
  v3_priv_protocol: { type: string, required: false, default: "aes-128", enum: ["aes-128", "des56", "3des", "none"], description: "SNMPv3: 加密协议" }
  v3_priv_password: { type: string, required: false, description: "SNMPv3: 加密密码" }
  v3_acl: { type: number, required: false, description: "SNMPv3: ACL 绑定" }
  # SNMP Trap
  trap_target: { type: string, required: false, description: "Trap: 目标 NMS IP" }
  trap_port: { type: number, required: false, default: 162, description: "Trap: 目标端口" }
  trap_security_name: { type: string, required: false, description: "Trap: 安全名" }
  trap_security_level: { type: string, required: false, default: "authentication", description: "Trap: 安全级别" }
  trap_source_interface: { type: string, required: false, description: "Trap: 源接口，如 Vlanif100" }
  # LLDP
  lldp_port: { type: string, required: false, description: "LLDP: 启用接口" }
  lldp_port_disable: { type: string, required: false, description: "LLDP: 禁用接口（预格式化）" }
  tlv_mgmt_address: { type: string, required: false, description: "LLDP: 管理地址 TLV" }
  tlv_system_description: { type: boolean, required: false, default: true, description: "LLDP: 发送系统描述 TLV" }
  tlv_port_description: { type: boolean, required: false, default: true, description: "LLDP: 发送端口描述 TLV" }
  msg_tx_hold: { type: number, required: false, default: 4, description: "LLDP: 发送保持乘数" }
  msg_tx_interval: { type: number, required: false, default: 30, description: "LLDP: 发送间隔（秒）" }
  reinit_delay: { type: number, required: false, default: 2, description: "LLDP: 初始化延迟（秒）" }
---
{{#eq config_type "ssh"}}
stelnet server enable
ssh server port 22
ssh server timeout 120
ssh authentication-type default {{ssh_auth_type}}
rsa local-key-pair create

aaa
 local-user {{ssh_user}} password cipher {{ssh_password}}
 local-user {{ssh_user}} privilege level {{ssh_user_level}}
 local-user {{ssh_user}} service-type {{ssh_service_type}}
 quit

user-interface vty 0 4
 authentication-mode aaa
 protocol inbound {{vty_protocol}}
 quit
{{/eq}}

{{#eq config_type "console"}}
user-interface console 0
 authentication-mode password
 set authentication password cipher {{console_password}}
 user privilege level {{console_level}}
 quit
{{/eq}}

{{#eq config_type "web"}}
{{#if web_https_enable}}
http secure-server enable
{{#if web_https_port}}http secure-server port {{web_https_port}}{{/if}}
{{/if}}
{{/eq}}

{{#eq config_type "all"}}
stelnet server enable
ssh server port 22
ssh authentication-type default {{ssh_auth_type}}
rsa local-key-pair create

aaa
 local-user {{ssh_user}} password cipher {{ssh_password}}
 local-user {{ssh_user}} privilege level {{ssh_user_level}}
 local-user {{ssh_user}} service-type {{ssh_service_type}}
 quit

user-interface console 0
 authentication-mode password
 set authentication password cipher {{console_password}}
 user privilege level {{console_level}}
 quit

user-interface vty 0 4
 authentication-mode aaa
 protocol inbound {{vty_protocol}}
 user privilege level {{vty_level}}
 quit

{{#if web_https_enable}}
http secure-server enable
{{#if web_https_port}}http secure-server port {{web_https_port}}{{/if}}
{{/if}}

{{#if mgmt_acl}}
acl {{mgmt_acl}}
{{#if mgmt_acl_rules}}{{mgmt_acl_rules}}{{/if}}
 quit
user-interface vty 0 4
 acl {{mgmt_acl}} inbound
 quit
{{/if}}
{{/eq}}

{{#eq config_type "snmp-v2c"}}
snmp-agent
snmp-agent sys-info contact {{sys_contact}}
{{#if sys_location}}snmp-agent sys-info location {{sys_location}}{{/if}}
snmp-agent sys-info version v2c
snmp-agent community read {{ro_community}}{{#if community_acl}} acl {{community_acl}}{{/if}}
snmp-agent community write {{rw_community}}{{#if community_acl}} acl {{community_acl}}{{/if}}
{{/eq}}

{{#eq config_type "snmp-v3"}}
snmp-agent
snmp-agent sys-info contact {{sys_contact}}
{{#if sys_location}}snmp-agent sys-info location {{sys_location}}{{/if}}
snmp-agent sys-info version v3
snmp-agent group v3 hwgroup {{#if v3_priv_protocol}}privacy{{else}}authentication{{/if}}{{#if v3_acl}} acl {{v3_acl}}{{/if}}
snmp-agent usm-user v3 {{v3_user}} hwgroup
{{#if v3_auth_protocol}}snmp-agent usm-user v3 {{v3_user}} hwgroup authentication-mode {{v3_auth_protocol}}{{#if v3_auth_password}} {{v3_auth_password}}{{/if}}{{/if}}
{{#if v3_priv_protocol}}snmp-agent usm-user v3 {{v3_user}} hwgroup privacy-mode {{v3_priv_protocol}}{{#if v3_priv_password}} {{v3_priv_password}}{{/if}}{{/if}}
{{/eq}}

{{#eq config_type "snmp-trap"}}
snmp-agent
snmp-agent sys-info contact {{sys_contact}}
{{#if sys_location}}snmp-agent sys-info location {{sys_location}}{{/if}}
snmp-agent trap enable
{{#if trap_source_interface}}snmp-agent trap source {{trap_source_interface}}{{/if}}
snmp-agent target-host trap address udp-domain {{trap_target}} udp-port {{trap_port}}{{#if trap_security_name}} params securityname {{trap_security_name}}{{/if}}{{#eq trap_security_level "privacy"}} privacy{{/eq}}
{{/eq}}

{{#eq config_type "lldp"}}
lldp enable

{{#if tlv_mgmt_address}}lldp management-address {{tlv_mgmt_address}}{{/if}}
{{#if tlv_system_description}}lldp tlv-enable system-description{{/if}}
{{#if tlv_port_description}}lldp tlv-enable port-description{{/if}}
lldp msgtx hold-multiplier {{msg_tx_hold}}
lldp msgtx interval {{msg_tx_interval}}
lldp reinit-delay {{reinit_delay}}

{{#if lldp_port}}
interface {{lldp_port}}
 lldp enable
 quit
{{/if}}
{{#if lldp_port_disable}}{{lldp_port_disable}}{{/if}}
{{/eq}}
