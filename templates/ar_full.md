---
type: ar_full
description: AR2200 (AR2220) 全配置 — 系统基础 + WAN 接口（串口/PPPoE/子接口/备份），基于 V200R003C00 官方 CLI
parameters:
  config_type: { type: string, required: true, enum: ["basic", "serial", "pppoe", "subinterface", "backup"], description: "配置类型" }
  # Basic system
  sysname: { type: string, required: false, description: "设备主机名" }
  timezone: { type: string, required: false, default: "Asia/Shanghai", description: "时区名称" }
  timezone_offset: { type: string, required: false, default: "08:00:00", description: "时区偏移" }
  banner_text: { type: string, required: false, description: "登录横幅" }
  # Telnet
  telnet_enable: { type: boolean, required: false, default: false, description: "启用 Telnet" }
  telnet_port: { type: number, required: false, default: 23, description: "Telnet 端口" }
  # SSH
  ssh_enable: { type: boolean, required: false, default: true, description: "启用 SSH" }
  ssh_user: { type: string, required: false, description: "SSH/Telnet 用户名" }
  ssh_password: { type: string, required: false, description: "SSH/Telnet 密码" }
  ssh_user_level: { type: number, required: false, default: 15, description: "用户级别 (0-15)" }
  rsa_bits: { type: number, required: false, default: 2048, description: "RSA 密钥位数" }
  # VTY
  vty_protocol: { type: string, required: false, default: "ssh", enum: ["ssh", "telnet", "all"], description: "VTY 入站协议" }
  vty_timeout: { type: number, required: false, default: 10, description: "VTY 超时（分钟）" }
  # Console
  console_password: { type: string, required: false, description: "Console 密码" }
  # DNS
  dns_primary: { type: string, required: false, description: "主 DNS" }
  dns_secondary: { type: string, required: false, description: "备 DNS" }
  # NTP
  ntp_server: { type: string, required: false, description: "NTP 服务器" }
  ntp_source_interface: { type: string, required: false, description: "NTP 源接口" }
  # Log
  log_enable: { type: boolean, required: false, default: true, description: "启用信息中心" }
  log_host: { type: string, required: false, description: "日志服务器 IP" }
  header_text: { type: string, required: false, description: "Motd 横幅" }
  # Serial WAN
  serial_interface: { type: string, required: false, description: "串口名，如 Serial1/0/0" }
  serial_ip: { type: string, required: false, description: "串口 IP 和掩码" }
  serial_protocol: { type: string, required: false, default: "ppp", enum: ["ppp", "hdlc", "fr"], description: "串口链路协议" }
  serial_authentication: { type: string, required: false, enum: ["pap", "chap"], description: "PPP 认证方式" }
  serial_ppp_user: { type: string, required: false, description: "PPP 用户名" }
  serial_ppp_password: { type: string, required: false, description: "PPP 密码" }
  serial_fr_dlci: { type: number, required: false, description: "Frame-Relay DLCI" }
  serial_fr_lmi: { type: string, required: false, default: "q933a", enum: ["q933a", "ansi", "nonstandard"], description: "FR LMI 类型" }
  serial_clock: { type: string, required: false, description: "DCE 时钟频率（bps）" }
  serial_physical_mode: { type: string, required: false, default: "sync", enum: ["sync", "async"], description: "物理模式" }
  # PPPoE
  dialer_interface: { type: string, required: false, description: "Dialer 接口名" }
  dialer_user: { type: string, required: false, description: "拨号用户名" }
  dialer_password: { type: string, required: false, description: "拨号密码" }
  dialer_bundle: { type: number, required: false, description: "Dialer bundle 编号" }
  dialer_physical_interface: { type: string, required: false, description: "PPPoE 物理接口" }
  dialer_acl: { type: number, required: false, description: "触发拨号的 ACL" }
  pppoe_negotiated_ip: { type: boolean, required: false, default: false, description: "IP 地址协商" }
  # Sub-interface
  sub_interface: { type: string, required: false, description: "主接口名" }
  sub_vlan: { type: number, required: false, description: "子接口 VLAN ID" }
  sub_ip: { type: string, required: false, description: "子接口 IP 掩码" }
  sub_dot1q_termination: { type: boolean, required: false, default: true, description: "启用 dot1q 终结" }
  # Backup
  backup_primary: { type: string, required: false, description: "主接口" }
  backup_secondary: { type: string, required: false, description: "备份接口" }
  backup_priority: { type: number, required: false, default: 10, description: "备份优先级" }
  backup_threshold: { type: string, required: false, description: "切换阈值" }
---
{{#eq config_type "basic"}}
sysname {{sysname}}

clock timezone {{timezone}} add {{timezone_offset}}

{{#if header_text}}header login information "{{header_text}}"{{/if}}
{{#if banner_text}}header shell information "{{banner_text}}"{{/if}}

{{#if dns_primary}}dns resolve{{/if}}
{{#if dns_primary}}dns server {{dns_primary}}{{/if}}
{{#if dns_secondary}}dns server {{dns_secondary}}{{/if}}

{{#if ntp_server}}
ntp-service unicast-server {{ntp_server}}
{{#if ntp_source_interface}}ntp-service source-interface {{ntp_source_interface}}{{/if}}
{{/if}}

{{#if console_password}}
user-interface console 0
 authentication-mode password
 set authentication password cipher {{console_password}}
 idle-timeout 0 0
 quit
{{/if}}

user-interface vty 0 4
 authentication-mode aaa
 protocol inbound {{vty_protocol}}
 idle-timeout {{vty_timeout}} 0
 quit

aaa
 local-user {{ssh_user}} password cipher {{ssh_password}}
 local-user {{ssh_user}} privilege level {{ssh_user_level}}
 local-user {{ssh_user}} service-type telnet ssh
 quit

{{#if ssh_enable}}
stelnet server enable
ssh server port 22
ssh authentication-type default password
rsa local-key-pair bits {{rsa_bits}}
rsa local-key-pair create
{{/if}}

{{#if telnet_enable}}
telnet server enable
telnet server port {{telnet_port}}
{{/if}}

{{#if log_enable}}info-center enable{{/if}}
{{#if log_host}}info-center loghost {{log_host}}{{/if}}
{{/eq}}

{{#eq config_type "serial"}}
interface {{serial_interface}}
 undo shutdown
 physical-mode {{serial_physical_mode}}
 link-protocol {{serial_protocol}}
{{#if serial_ip}} ip address {{serial_ip}}{{/if}}
{{#if serial_clock}} clock rate {{serial_clock}}{{/if}}

{{#eq serial_protocol "ppp"}}
{{#if serial_authentication}}
 ppp authentication-mode {{serial_authentication}}
{{#if serial_ppp_user}} ppp chap user {{serial_ppp_user}}{{/if}}
{{#if serial_ppp_password}} ppp chap password cipher {{serial_ppp_password}}{{/if}}
{{/if}}
{{/eq}}

{{#eq serial_protocol "fr"}}
{{#if serial_fr_dlci}} fr dlci {{serial_fr_dlci}}{{/if}}
 lmi type {{serial_fr_lmi}}
{{/eq}}
 quit
{{/eq}}

{{#eq config_type "pppoe"}}
interface {{dialer_interface}}
 link-protocol ppp
{{#if pppoe_negotiated_ip}} ip address ppp-negotiate{{/if}}
 ppp chap user {{dialer_user}}
 ppp chap password cipher {{dialer_password}}
 ppp ipcp dns request
 dialer user {{dialer_user}}
 dialer bundle {{dialer_bundle}}
 dialer-group 1
 quit

interface {{dialer_physical_interface}}
 undo shutdown
 pppoe-client dial-bundle-number {{dialer_bundle}}
 quit

{{#if dialer_acl}}
acl {{dialer_acl}}
 rule 5 permit ip
 quit
dialer-rule 1 acl {{dialer_acl}}
{{else}}
dialer-rule 1 ip permit
{{/if}}
{{/eq}}

{{#eq config_type "subinterface"}}
interface {{sub_interface}}.{{sub_vlan}}
 vlan-type dot1q {{sub_vlan}}
{{#if sub_dot1q_termination}} dot1q termination enable{{/if}}
 ip address {{sub_ip}}
 arp broadcast enable
 quit
{{/eq}}

{{#eq config_type "backup"}}
interface {{backup_primary}}
 standby interface {{backup_secondary}}
{{#if backup_priority}} standby priority {{backup_priority}}{{/if}}
{{#if backup_threshold}} standby {{backup_threshold}}{{/if}}
 quit
{{/eq}}
